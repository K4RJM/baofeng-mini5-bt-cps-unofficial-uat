"""Executable Thumb-2 patch routines for the hash-pinned NRF .26 image.
All addresses are application-relative. RF sampling reads 0x6f and 0x64,
never writes registers. Data cache resides above the previous .26 stack
limit, bounded below 0x20008000. The factory main, RF/TX/squelch routines,
channel storage, scan qualification and external font pack are retained.
"""
external={4628: 'copy_bytes', 83172: 'fmt', 67344: 'load_clock_mode', 92568: 'lcd_pixels', 45564: 'rect', 63708: 'rfread', 14788: 'stock_tick', 15892: 'stock_dispatch', 89168: 'stock_main', 69916: 'clock_update', 125726: 'scan_draw', 18024: 'stock_scan_refresh', 117692: 'text_small'}

preamble=r"""
.syntax unified
.thumb
.text
.equ RAM, 0x20007870
.equ POLL, 4
.equ LAST, 8
.equ PHASE, 12
.equ COUNT, 16
.equ PREV, 17
.equ FIRST, 18
.equ SECOND, 19
.equ SUM, 20
.equ REF, 24
.equ HIST, 28
.equ ROWS, 112
.equ WAVE_END, 100
.equ SIDE, 196
.equ END, 200
.equ ASSET, RAM+END
.equ DISP, 0x20007800
"""

pieces={}

pieces['wave_update']=r"""
.thumb_func
wave_update:
    push {r0,r1,r4-r7,lr}
    sub sp,#68
    ldr r4,=RAM+HIST
    mov r5,r0
    movs r7,#0
1:  ldrb r0,[r4,r7]
    adds r1,r7,r5
    cmp r7,#71
    beq 3f
    cmp r1,#72
    bhs 2f
    ldrb r1,[r4,r1]
    b 4f
2:  movs r1,#0
    b 4f
3:  ldr r1,[sp,#72]
4:  cmp r0,r1
    beq 8f
    strb r1,[r4,r7]
    movw r2,#6439
    cbz r1,5f
    movw r2,#2047
    cmp r1,#13
    blo 5f
    movw r2,#20404
    cmp r1,#21
    it hs
    movwhs r2,#64800
5:  add r0,sp,#4
    add.w r1,r1,r1,lsr #2   /* extent = floor(5*level/4) */
    lsrs r3,r1,#1
    rsb r3,r3,#15
    adds r1,r3
    movs r6,#0
6:  mov.w lr,#0
    cmp r6,r3
    blo 7f
    cmp r6,r1
    it ls
    movls lr,r2
7:  strh lr,[r0],#2
    adds r6,#1
    cmp r6,#31
    blo 6b
    add r0,sp,#4
    str r0,[sp]
    movs r0,#96
    lsls r1,r7,#1
    adds r1,#9
    movs r2,#1
    movs r3,#31
    bl lcd_pixels
8:  adds r7,#1
    cmp r7,#72
    blo 1b
    add sp,#76
    pop {r4-r7,pc}
.ltorg
"""

# NRF RF register 0x6f reports an already detected audio envelope, not the
# instantaneous ADC waveform used by UV-32. Restore the .26 verified noise
# threshold and fallback; aggregate actual amplitude instead of differencing.
pieces['audio_poll']=r"""
.thumb_func
audio_poll:
    push {r4-r6,lr}
    ldr r4,=RAM
    ldr r5,[r4]
    ldr r0,[r4,#POLL]
    subs r0,r5,r0
    cmp r0,#5
    blo 9f
    str r5,[r4,#POLL]
    ldrb r5,[r4,#COUNT]
    cmp r5,#255
    beq 9f
    bl read_envelope
    adds r1,r5,#1
    strb r1,[r4,#COUNT]
    ldr r1,[r4,#SUM]
    adds r1,r0
    str r1,[r4,#SUM]
    ldrb r1,[r4,#FIRST]
    cmp r0,r1
    it hi
    strbhi r0,[r4,#FIRST]
9:  pop {r4-r6,pc}
.thumb_func
read_envelope: /* amplitude units: primary raw-48, alternate 2*bitlength */
    push {r4,lr}
    movs r0,#111
    bl rfread
    ands r0,r0,#127
    beq 1f
    subs r0,#48
    it lo
    movlo r0,#0
    pop {r4,pc}
1:  movs r0,#100
    bl rfread
    clz r0,r0
    rsb r0,r0,#32
    lsls r0,#1
    pop {r4,pc}
.ltorg
"""

pieces['audio_take']=r"""
.thumb_func
audio_take:             /* r0 = RAM base; returns native level 0..24. */
    push {r4,lr}
    mov r4,r0
    ldrb r1,[r4,#COUNT]
    cbz r1,4f
    ldr r2,[r4,#SUM]
    udiv r2,r2,r1
    ldrb r1,[r4,#FIRST]
    subs r2,r1,r2
    sub.w r2,r1,r2,lsr #2  /* retain 75% peak and 25% mean */
    b 5f
4:  bl read_envelope    /* real, on-demand sample if foreground was busy */
    mov r2,r0
5:  movs r3,#0
    str r3,[r4,#COUNT]
    str r3,[r4,#SUM]
    ldr r1,[r4,#REF]
    cmp r1,#32
    it lo
    movlo r1,#32
    adds r0,r1,r2          /* use previous reference for this peak */
    subs r3,r2,r1
    blo 1f
    add.w r1,r1,r3,lsr #2
    b 2f
1:  subs r3,r1,r2
    adds r3,#7
    sub.w r1,r1,r3,lsr #3
2:  str r1,[r4,#REF]
    movs r3,#34
    muls r2,r3,r2
    udiv r0,r2,r0         /* max floor(34*79/(32+79)) = 24 */
    pop {r4,pc}
"""

pieces['wave_tick']=r"""
.thumb_func
wave_tick:
    push {r4,lr}
    ldr r4,=RAM
    ldr r0,[r4]
    ldr r1,[r4,#LAST]
    str r0,[r4,#LAST]
    subs r0,r0,r1
    movw r2,#5000
    cmp r0,r2
    it hi
    movhi r0,r2
    movs r1,#72
    ldr r3,[r4,#PHASE]
    mla r0,r0,r1,r3
    udiv r1,r0,r2
    mls r0,r1,r2,r0
    str r0,[r4,#PHASE]
    cbz r1,1f
    mov r4,r1
    ldr r0,=RAM
    bl audio_take
    mov r1,r0
    mov r0,r4
    pop.w {r4,lr}
    b.w wave_update
1:  pop {r4,pc}
.ltorg
"""

pieces['wave_reset']=r"""
.thumb_func
wave_reset:
    ldr r0,=RAM
    ldr r1,[r0]
    str r1,[r0,#POLL]
    movw r2,#5000
    subs r1,r1,r2
    str r1,[r0,#LAST]
    movs r1,#0
    str r1,[r0,#PHASE]
    str r1,[r0,#COUNT]
    str r1,[r0,#SUM]
    str r1,[r0,#REF]
    add r0,#HIST
    movs r2,#72/4
    mov.w r1,#0xffffffff
1:  stm r0!,{r1}
    subs r2,#1
    bne 1b
    bx lr
.ltorg
"""

pieces['clear_rows']=r"""
.thumb_func
clear_rows:
    ldr r0,=RAM+ROWS
    ldr r1,[r0]
    cbz r1,1f
    movs r1,#0
    strb r1,[r0,#-10]
    str r1,[r0]
    str r1,[r0,#28]
    str r1,[r0,#56]
1:  bx lr
.ltorg
"""

pieces['panel']=r"""
.thumb_func
panel:
    push {r4-r7,lr}
    sub sp,#4
    ldr r5,=DISP
    ldr r0,=0x20000641
    ldrb r0,[r0]
    cbz r0,1f
    cmp r0,#3
    bne 9f
1:  ldr r7,=0x20000800
    ldrb.w r0,[r7,#140]
    cmp r0,#0
    bne 9f
    ldrb.w r0,[r7,#192]
    cmp r0,#0
    beq 9f
    ldr r7,=0x200001dc
    ldrb r0,[r7]
    cbz r0,1f
    ldr r1,=RAM+ROWS
    ldrb r2,[r1,#84]
    ldr r3,=0x200007ae
    ldrb r3,[r3]
    cmp r2,r3
    beq 2f
    strb r3,[r1,#84]
1:  bl clear_rows
2:  ldrb.w r6,[r5,#214]
    ldrb.w r0,[r5,#213]
    movs r4,#3
    cbnz r0,3f
    bl scan_active
    movs r4,#4
    cbnz r0,3f
    ldrb r0,[r7,#-63]  /* 0x2000019d */
    movs r4,#1
    cmp r0,#0
    it ne
    movne r4,#2
3:  cmp r4,#4
    bne 4f
    ldrb.w r0,[r5,#216]
    cbz r0,4f
    cmp r0,#107
    it ls
    blls scan_draw
4:  cmp r4,#1
    beq 5f
    cmp r4,#4
    bne 6f
5:  mov r0,r4
    subs r1,r6,r4
    it ne
    movne r1,#1
    bl clock_update
    b 7f
6:  cmp r4,r6
    beq 8f
    movs r0,#0
    str r0,[sp]
    movs r0,#85
    movs r1,#2
    movs r2,#156
    movs r3,#12
    bl rect
7:  cmp r4,r6
    beq 8f
    strb.w r4,[r5,#214]
    movs r1,#0
    str r1,[sp]
    movs r0,#95
    movs r2,#160
    movs r3,#33
    bl rect
    cmp r4,#2
    beq 10f
    cmp r4,#3
    beq 10f
    bl heard_draw
    b 11f
10: bl wave_reset
8:  subs r0,r4,#2
    cmp r0,#1
    bhi 11f
    bl wave_tick
11: add sp,#4
    pop {r4-r7,pc}
9:  movs r0,#0
    strb.w r0,[r5,#214]
    bl clear_rows
    b 11b
.ltorg
"""

pieces['scan_active']=r"""
.thumb_func
scan_active:
    ldr r0,=0x200001dc
    ldrb r0,[r0]
    cmp r0,#1
    beq 1f
    cmp r0,#4
    bne 2f
1:  ldr r0,=0x20000641
    ldrb r0,[r0]
    cmp r0,#3
    ite eq
    moveq r0,#1
    movne r0,#0
    bx lr
2:  movs r0,#0
    bx lr
.ltorg
"""

pieces['poll_wrapper']=r"""
.thumb_func
poll_wrapper:
    push {r4,lr}
    bl stock_dispatch
    ldr r0,=0x200078d6
    ldrb r0,[r0]
    subs r0,#2
    cmp r0,#1
    bhi 1f
    bl audio_poll
    bl wave_tick
1:  pop {r4,pc}
.ltorg
"""

pieces['tick_hook']=r"""
.thumb_func
tick_hook:
    ldr r0,=RAM
    ldr r1,[r0]
    adds r1,#1
    str r1,[r0]
    ldr r1,=0x200005c4
    movs r0,#1
    str r0,[r1,#16]
    b.w stock_tick
.ltorg
"""

pieces['start_hook']=r"""
.thumb_func
start_hook:
    ldr r0,=RAM
    movs r1,#0
    movs r2,#END/4
1:  stm r0!,{r1}
    subs r2,#1
    bne 1b
    mov r1,r0
    ldr r0,=0x0801d8d8
    movw r2,#1436
    bl expand
    b.w stock_main
.ltorg
"""

pieces['heard_draw']=r"""
.thumb_func
heard_draw:
    push {r4-r7,lr}
    sub sp,#12
    ldr r4,=RAM+ROWS
    movs r5,#97
1:  ldr r0,[r4]
    cbz r0,2f
    movs r6,#0
    movw r3,#65535
    strd r6,r3,[sp]
    mov r0,r5
    movs r1,#3
    adds r2,r4,#4
    movs r3,#16
    bl text_small
    movw r3,#23999
    strd r6,r3,[sp]
    mov r0,r5
    movs r1,#103
    add r2,r4,#20
    movs r3,#6
    bl text_small
    adds r4,#28
    adds r5,#11
    cmp r5,#130
    blo 1b
2:  add sp,#12
    pop {r4-r7,pc}
.ltorg
"""

pieces['heard_log']=r"""
.thumb_func
heard_log:
    push.w {r4-r10,lr}
    ldr r4,=RAM+ROWS
    ldr r5,=0x20000700
    ldrb.w r7,[r5,#174]
    cmp r7,#1
    bhi 9f
    add.w r6,r5,#256
    ldrb.w r0,[r6,#140]
    cmp r0,#0
    bne 9f
    ldrb.w r0,[r6,#192]
    cmp r0,#0
    beq 9f
    ldrb.w r0,[r6,#162]
    lsls r1,r7,#2
    lsrs r0,r1
    and r8,r0,#15
    movs r0,#30
    mla r6,r7,r0,r6
    ldr.w r9,[r6,#200]
    ldr r0,=99999999
    subs r1,r9,#1
    cmp r1,r0
    bhi 9f
    mov r10,r9
    cmp r8,#1
    bne 1f
    add r0,r5,r7,lsl #2
    ldrh.w r10,[r0,#70]
    adds r10,#1
1:  ldrb r0,[r4,#84]
    cmp r0,r7
    beq 8f
    strb r7,[r4,#84]
    bl clear_rows
8:  ldr r0,[r4]
    cmp r0,r10
    beq 3f
    ldr r0,[r4,#28]
    cmp r0,r10
    beq 2f
    add r0,r4,#56
    add r1,r4,#28
    movs r2,#28
    bl copy_bytes
2:  add r0,r4,#28
    mov r1,r4
    movs r2,#28
    bl copy_bytes
3:  str r10,[r4]
    adds r5,r4,#4
    add r6,#214
    cmp r8,#1
    bne 5f
    ldrb r0,[r6]
    subs r0,#32
    cmp r0,#94
    bhi 5f
    movs r1,#16
4:  subs r1,#1
    ldrb r0,[r6,r1]
    subs r2,r0,#32
    cmp r2,#94
    it hi
    movhi r0,#32
    strb r0,[r5,r1]
    cmp r1,#0
    bne 4b
    b 7f
5:  ldr r1,=0x080100b0
    movw r0,#34464
    movt r0,#1
    udiv r2,r9,r0
    mls r3,r2,r0,r9
    mov r0,r5
    bl fmt
    movs r1,#9
    movs r0,#32
6:  strb r0,[r5,r1]
    adds r1,#1
    cmp r1,#16
    blo 6b
7:  add r0,r4,#20
    bl capture_clock
    movs r1,#0
    strb r1,[r4,#-10]
9:  pop.w {r4-r10,pc}
.ltorg
"""

pieces['capture_clock']=r"""
.thumb_func
capture_clock:
    ldr r3,=0x200026d4
    ldrb r1,[r3,#21]
    ldrb r2,[r3,#22]
    ldrb r3,[r3,#2]
    cmp r3,#1
    it ne
    movne r1,#255
    ldr r3,=0x200008b8
    ldrb r3,[r3]
    cbnz r3,1f
    movs r1,#255
1:  ldrb r3,[r0,#-26]
    cmp r3,#0
    it eq
    moveq r3,#2
    b.w format_clock
.ltorg
"""

pieces['expand']=r"""
.thumb_func
expand: /* r0 src, r1 dst, r2 exact output length. No writes outside dst. */
    push {r4-r6,lr}
    add r2,r1
1:  ldrb r3,[r0],#1
    cmp r3,#128
    bhs 3f
    adds r3,#1
2:  ldrb r4,[r0],#1
    strb r4,[r1],#1
    subs r3,#1
    bne 2b
    b 6f
3:  cmp r3,#192
    bhs 4f
    ubfx r4,r3,#5,#1
    and r3,r3,#31
    b 5f
4:  ubfx r4,r3,#2,#4
    and r3,r3,#3
    ldrb r5,[r0],#1
    orr r3,r5,r3,lsl #8
5:  adds r4,#2
    subs r5,r1,r3
    subs r5,#1
7:  ldrb r6,[r5],#1
    strb r6,[r1],#1
    subs r4,#1
    bne 7b
6:  cmp r1,r2
    blo 1b
    pop {r4-r6,pc}
"""

pieces['header_clock']=r"""
.thumb_func
header_clock:           /* r0=y, r1=h, r2=m, r3=mode. */
    push {r0-r4,lr}
    mov r4,r0
    add r0,sp,#8
    bl format_clock
    mov r0,r4
    movs r1,#122
    add r2,sp,#8
    movs r3,#0
    str r3,[sp]
    movw r3,#65535
    str r3,[sp,#4]
    movs r3,#6
    bl text_small
    pop {r0-r4,pc}
.ltorg
"""

pieces['format_clock']=r""".thumb_func
format_clock:
    push {r4-r6,lr}
    mov r5,r0
    cmp r1,#23
    bhi 4f
    cmp r2,#59
    bhi 4f
    movs r4,#90
    cmp r3,#3
    beq 3f
    ldr r0,=0x200008c3
    ldrb r0,[r0]
    adds r0,#12
    adds r1,r0
    movs r0,#24
    udiv r6,r1,r0
    mls r1,r6,r0,r1
    movs r4,#32
    cmp r3,#2
    bne 3f
    cmp r1,#12
    ite lo
    movlo r4,#65
    movhs r4,#80
    it hs
    subhs r1,#12
    cmp r1,#0
    it eq
    moveq r1,#12
3:  mov r3,r2
    mov r2,r1
    ldr r1,=0x080100c1
    mov r0,r5
    bl fmt
    strb r4,[r5,#5]
    movs r0,#0
    strh r0,[r5,#6]
    pop {r4-r6,pc}
4:  ldr r1,=0x2d3a2d2d
    movw r2,#0x202d
    str r1,[r5]
    str r2,[r5,#4]
    pop {r4-r6,pc}
.ltorg
"""

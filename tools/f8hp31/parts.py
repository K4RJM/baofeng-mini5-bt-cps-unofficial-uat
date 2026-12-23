# SPDX-License-Identifier: GPL-3.0-or-later
"""Executable Thumb-2 patch routines for the hash-pinned NRF .30 image.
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

pieces['audio_poll']=r"""
.thumb_func
audio_poll:
    push {r4-r6,lr}
    ldr r4,=RAM
    ldr r5,[r4]
    ldr r0,[r4,#POLL]
    subs r0,r5,r0
    beq 9f
    str r5,[r4,#POLL]
    ldrb r5,[r4,#COUNT]
    cmp r5,#255
    beq 9f
    movs r0,#111
    bl rfread
    ands r0,r0,#127
    bne 1f
    movs r0,#100
    bl rfread
    clz r0,r0
    rsb r0,r0,#32
    lsls r0,#1
1:  adds r1,r5,#1
    strb r1,[r4,#COUNT]
    ldrb r1,[r4,#PREV]
    strb r0,[r4,#PREV]
    cbz r5,9f
    subs r0,r0,r1
    it mi
    rsbmi r0,r0,#0
    lsls r0,#1
    ldr r1,[r4,#SUM]
    adds r1,r0
    str r1,[r4,#SUM]
    ldrb r1,[r4,#FIRST]
    cmp r0,r1
    itt hi
    strbhi r0,[r4,#FIRST]
    movhi r0,r1
    ldrb r1,[r4,#SECOND]
    cmp r0,r1
    it hi
    strbhi r0,[r4,#SECOND]
9:  pop {r4-r6,pc}
.ltorg
"""

pieces['audio_take']=r"""
.thumb_func
audio_take:             /* r0 = RAM base; returns native level 0..24. */
    push {r4,lr}
    mov r4,r0
    ldrb r1,[r4,#COUNT]
    subs r1,#1
    bls 4f
    ldr r2,[r4,#SUM]
    cmp r1,#5
    blo 3f
    ldrb r3,[r4,#FIRST]
    subs r2,r2,r3
    ldrb r3,[r4,#SECOND]
    subs r2,r2,r3
    subs r1,#2
3:  udiv r2,r2,r1
    b 5f
4:  movs r2,#0
5:  movs r3,#0
    str r3,[r4,#COUNT]
    str r3,[r4,#SUM]
    subs r2,#2
    it lo
    movlo r2,#0
    ldr r1,[r4,#REF]
    cmp r2,r1
    bls 1f
    adds r1,r2,r1
    lsrs r1,#1
    b 2f
1:  subs r3,r1,r2
    adds r3,#7
    sub.w r1,r1,r3,lsr #3
2:  cmp r1,#10
    it lo
    movlo r1,#10
    str r1,[r4,#REF]
    rsb r2,r2,r2,lsl #4
    udiv r0,r2,r1
    cmp r0,#24
    it hi
    movhi r0,#24
    pop {r4,pc}
"""

del external[0x1eb1e]
external.update({0x1bb68:'header_cache',0x1e020:'scan_label'})
pieces['scan_header']=r"""
.thumb_func
scan_header:
    push {r3-r7,lr}
    mov r4,r0
    ldr r5,=RAM
    bl header_cache
    cbz r0,visit
    mov r0,r4
    bl scan_label
    movs r6,#7
    movs r7,#0
    b stamp
visit:
    ldrb.w r6,[r5,#100]
    adds r7,r6,#2
    and r7,r7,#6
stamp:
    ldr r1,[r5]
    str r1,[r5,#108]
    b paint
.thumb_func
half_ready:
    push {r3-r7,lr}
    mov r4,r0
    ldr r5,=RAM
    ldrb.w r6,[r5,#100]
    lsls r0,r6,#31
    bne done
    adds r7,r6,#1
paint:
    strb.w r7,[r5,#100]
    adds r4,#18
loop:
    movw r0,#0x19b7
    cmp r6,r7
    it eq
    movweq r0,#2047
    str r0,[sp]
    mov r0,r4
    movs r1,#13
    muls r1,r6
    adds r1,#29
    movs r2,#10
    movs r3,#3
    bl rect
    cmp r6,r7
    beq done
    cmp r7,#0
    ite eq
    subeq r6,#1
    movne r6,r7
    b loop
done:
    pop {r3-r7,pc}
.ltorg
"""

pieces['scan_active']=r'''
.thumb_func
scan_active:
    ldrb r0,[r7]
    cmp r0,#1
    beq 1f
    cmp r0,#4
    bne 2f
1:  ldr r0,=0x20000641
    ldrb r0,[r0]
    cmp r0,#3
    beq 3f
2:  movs r0,#0
3:  bx lr
.thumb_func
scan_half:
    ldr r1,=RAM
    ldr r2,[r1]
    ldr r1,[r1,#108]
    subs r2,r2,r1
    cmp r2,#50
    blo 3b
    b.w half_ready
.ltorg
'''

# SPDX-License-Identifier: GPL-3.0-or-later
"""Executable Thumb-2 patch routines for the hash-pinned NRF .29 image.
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
    itt hi
    strbhi r0,[r4,#FIRST]
    movhi r0,r1
    ldrb r1,[r4,#SECOND]
    cmp r0,r1
    it hi
    strbhi r0,[r4,#SECOND]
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
    cmp r1,#5
    blo 3f
    ldrb r3,[r4,#FIRST]
    subs r2,r2,r3
    ldrb r3,[r4,#SECOND]
    subs r2,r2,r3
    subs r1,#2
3:  udiv r2,r2,r1
    b 5f
4:  bl read_envelope
    mov r2,r0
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

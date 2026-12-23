"""Assemble Thumb-2 with the LLVM C API (no external compiler executable)."""
import ctypes as c
from pathlib import Path
L=c.CDLL("libLLVM-17.so")
P=c.c_void_p
S=c.c_char_p
I=c.c_int
def api(name,restype,*args):
    f=getattr(L,name);f.argtypes=args;f.restype=restype;return f
for kind in ['TargetInfo','Target','TargetMC','AsmParser','AsmPrinter']:
    getattr(L,'LLVMInitializeARM'+kind)()
ctx=api('LLVMContextCreate',P)()
mod=api('LLVMModuleCreateWithNameInContext',P,S,P)(b'waveform',ctx)
triple=b'thumbv7em-none-eabi'
api('LLVMSetTarget',None,P,S)(mod,triple)
src=Path(__file__).with_name('waveform_thumb.S').read_bytes()
api('LLVMSetModuleInlineAsm2',None,P,S,c.c_size_t)(mod,src,len(src))
target=P();err=S()
assert not api('LLVMGetTargetFromTriple',I,S,c.POINTER(P),c.POINTER(S))(triple,c.byref(target),c.byref(err))
tm=api('LLVMCreateTargetMachine',P,P,S,S,S,I,I,I)(target,triple,b'cortex-m4',b'+thumb2',2,0,0)
assert tm
out=Path(__file__).with_name('waveform_thumb.o')
assert not api('LLVMTargetMachineEmitToFile',I,P,P,S,I,c.POINTER(S))(tm,mod,str(out).encode(),1,c.byref(err)),err.value
print(out)

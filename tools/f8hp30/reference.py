"""Compile the original UV-32 accumulation and scan_audio_take from the
pinned UAT source. Test-only input is a sequence of unsigned magnitudes."""
from pathlib import Path
from zipfile import ZipFile
from hashlib import sha256
import ctypes,subprocess,tempfile
def reference():
    archive=Path(__file__).resolve().parents[2]/'assets/Ham-Rx_Classic_1.1.96_Source.zip'
    assert sha256(archive.read_bytes()).hexdigest()=='7a93be96e86ab94aab4b8e6257977bc9cee06e9c9b310b4eb169bf42477e07bf'
    with ZipFile(archive) as z:
        s=z.read('src/classic_scan_audio.inc').decode()
    # Feed one initial value and cumulative test magnitudes into the exact
    # delta accumulator. No synthesized samples are used in radio firmware.
    accum=s[s.index('        if(af_count++)'):s.index('    }else if(ADC_CR')]
    src=s[:s.index('static void scan_audio_poll')]+'''static void feed(unsigned x){
'''+accum+'}\n'+s[s.index('static unsigned scan_audio_take'):]+'''
unsigned run(unsigned ref,unsigned char *values,unsigned n,unsigned *next){
  af_ref=ref;
  unsigned x=0; feed(x);
  for(unsigned i=0;i<n;i++){x+=values[i];feed(x);}
  unsigned result=scan_audio_take(); *next=af_ref; return result;
}
'''
    with tempfile.TemporaryDirectory() as d:
        path=Path(d)/'ref.so'
        subprocess.run(['cc','-std=c11','-O2','-shared','-fPIC','-x','c','-','-o',str(path)],input=src,text=True,check=True)
        lib=ctypes.CDLL(str(path))
    def compare(ref,mags):
        # For a sparse window, compute an ordinary mean and test that
        # magnitude via the UV-32 scaler. Trim is tested for all n>=5.
        if len(mags)<5:mags=[sum(mags)//len(mags)]*5
        out=ctypes.c_uint()
        level=lib.run(ref,bytes(mags),len(mags),ctypes.byref(out))
        return level,out.value
    return compare

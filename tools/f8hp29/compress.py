"""Lossless byte LZ for hash-pinned bitmap and menu text ranges.
0..127: literal run n+1; 128..191: short match length 2..3,
distance 1..32; 192..255: long match length 2..17, distance 1..1024.
"""
def compress(b):
    n=len(b);cost=[0]*(n+1);pick=[None]*n
    for i in range(n-1,-1,-1):
        best=(10**9,None)
        for l in range(1,min(128,n-i)+1):
            c=1+l+cost[i+l]
            if c<best[0]:best=(c,(l,0,0))
        for d in range(1,min(i,1024)+1):
            l=0
            while l<min(17,n-i) and b[i+l]==b[i+l-d]:l+=1
            for k in range(2,l+1):
                c=2+cost[i+k]
                if c<best[0]:best=(c,(k,d,2))
            if d<=32:
                for k in range(2,min(3,l)+1):
                    c=1+cost[i+k]
                    if c<best[0]:best=(c,(k,d,1))
        cost[i],pick[i]=best
    out=bytearray();i=0
    while i<n:
        l,d,t=pick[i]
        if t==1:out.append(0x80|((l-2)<<5)|(d-1))
        elif t==2:
            d-=1;out.extend([0xc0|((l-2)<<2)|(d>>8),d&255])
        else:out.append(l-1);out.extend(b[i:i+l])
        i+=l
    return bytes(out)
def decompress(b,n):
    out=bytearray();i=0
    while len(out)<n:
        c=b[i];i+=1
        if c<128:
            l=c+1;out.extend(b[i:i+l]);i+=l;continue
        if c<192:l=((c>>5)&1)+2;d=(c&31)+1
        else:l=((c>>2)&15)+2;d=((c&3)<<8|b[i])+1;i+=1
        for _ in range(l):out.append(out[-d])
    assert len(out)==n and i==len(b)
    return bytes(out)

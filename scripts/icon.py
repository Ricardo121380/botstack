"""Generate a 256px RGBA mark with coverage antialiasing. Standard library only."""
import struct, zlib, pathlib, math
def chunk(k,v):
    return struct.pack('>I', len(v))+k+v+struct.pack('>I',zlib.crc32(k+v))
def sample(x,y):
    a,b=abs(x-128),abs(y-128)
    if math.hypot(max(0,a-71),max(0,b-71))>53:return (0,0,0,0)
    color=(14,24+int((256-y)/14),45+int(x/14),255)
    for center,c in [(163,(36,157,198,255)),(127,(62,213,193,255)),(91,(184,255,226,255))]:
        if a*.48+abs(y-center)<38 and a<73: color=c
    if 78<x<178 and 76<y<107 and math.hypot(max(a-32,0),max(abs(y-91)-2,0))<14:
        color=(14,33,52,255)
        if math.hypot(a-20,y-91)<6: color=(192,255,229,255)
    return color
raw=bytearray()
for y in range(256):
    raw.append(0)
    for x in range(256):
        samples=[sample(x+(i+.5)/3,y+(j+.5)/3) for i in range(3) for j in range(3)]
        raw.extend(sum(v)//9 for v in zip(*samples))
pathlib.Path('icon.png').write_bytes(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',256,256,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(raw,9))+chunk(b'IEND',b''))

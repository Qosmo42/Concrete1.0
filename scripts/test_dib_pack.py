import ctypes, ctypes.wintypes as wt, numpy as np
from PIL import Image, ImageDraw
gdi32 = ctypes.WinDLL('gdi32', use_last_error=True)
gdi32.CreateCompatibleDC.argtypes=[wt.HDC]; gdi32.CreateCompatibleDC.restype=wt.HDC
gdi32.DeleteDC.argtypes=[wt.HDC]; gdi32.DeleteDC.restype=wt.BOOL
gdi32.SelectObject.argtypes=[wt.HDC, wt.HGDIOBJ]; gdi32.SelectObject.restype=wt.HGDIOBJ
gdi32.DeleteObject.argtypes=[wt.HGDIOBJ]; gdi32.DeleteObject.restype=wt.BOOL
class BIH(ctypes.Structure):
    _fields_=[('biSize',wt.DWORD),('biWidth',ctypes.c_long),('biHeight',ctypes.c_long),('biPlanes',wt.WORD),('biBitCount',wt.WORD),('biCompression',wt.DWORD),('biSizeImage',wt.DWORD),('biXPelsPerMeter',ctypes.c_long),('biYPelsPerMeter',ctypes.c_long),('biClrUsed',wt.DWORD),('biClrImportant',wt.DWORD)]
class BMI(ctypes.Structure):
    _fields_=[('bmiHeader',BIH),('bmiColors',wt.DWORD*3)]
gdi32.CreateDIBSection.argtypes=[wt.HDC, ctypes.c_void_p, ctypes.c_uint, ctypes.POINTER(ctypes.c_void_p), wt.HANDLE, wt.DWORD]; gdi32.CreateDIBSection.restype=wt.HBITMAP
gdi32.StretchDIBits.argtypes=[wt.HDC, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_uint, wt.DWORD]; gdi32.StretchDIBits.restype=ctypes.c_int
# source: 64x32, left 32 px black, right white
im=Image.new('1',(64,32),1)  # 1=white
for y in range(32):
    for x in range(32): im.putpixel((x,y),0)
bits_white=np.array(im,dtype=bool)
packed=np.packbits(bits_white,axis=1,bitorder='big')
src=np.ascontiguousarray(packed)
stride_src=src.shape[1]
sbmi=BMI(); sbmi.bmiHeader.biSize=ctypes.sizeof(BIH); sbmi.bmiHeader.biWidth=64; sbmi.bmiHeader.biHeight=-32; sbmi.bmiHeader.biPlanes=1; sbmi.bmiHeader.biBitCount=1; sbmi.bmiHeader.biCompression=0; sbmi.bmiHeader.biSizeImage=src.nbytes; sbmi.bmiHeader.biClrUsed=2; sbmi.bmiHeader.biClrImportant=2
sbmi.bmiColors[0]=0x00000000; sbmi.bmiColors[1]=0x00FFFFFF
# dest 24bpp top-down
hdc=gdi32.CreateCompatibleDC(None)
dbmi=BMI(); dbmi.bmiHeader.biSize=ctypes.sizeof(BIH); dbmi.bmiHeader.biWidth=64; dbmi.bmiHeader.biHeight=-32; dbmi.bmiHeader.biPlanes=1; dbmi.bmiHeader.biBitCount=24; dbmi.bmiHeader.biCompression=0
dst_ptr=ctypes.c_void_p()
hbm=gdi32.CreateDIBSection(hdc, ctypes.byref(dbmi), 0, ctypes.byref(dst_ptr), None, 0)
old=gdi32.SelectObject(hdc, hbm)
src_buf=(ctypes.c_ubyte*src.nbytes).from_buffer(src)
res=gdi32.StretchDIBits(hdc,0,0,64,32,0,0,64,32,ctypes.cast(src_buf,ctypes.c_void_p),ctypes.byref(sbmi),0,0x00CC0020)
print("StretchDIBits rows:", res)
arr=(ctypes.c_ubyte*(64*32*3)).from_address(dst_ptr.value)
def px(x,y):
    o=(y*64+x)*3; return (int(arr[o+2]),int(arr[o+1]),int(arr[o]))
print("dest pixel (5,5) [left, should be black]:", px(5,5))
print("dest pixel (60,5) [right, should be white]:", px(60,5))
gdi32.SelectObject(hdc, old); gdi32.DeleteObject(hbm); gdi32.DeleteDC(hdc)

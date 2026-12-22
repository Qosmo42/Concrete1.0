// Native UTF-16 channel file loading, using the host's real managed strings.
static std::string toUtf8(const std::wstring& value){if(value.empty())return "";int n=WideCharToMultiByte(CP_UTF8,0,value.data(),(int)value.size(),nullptr,0,nullptr,nullptr);std::string out(n,'\0');WideCharToMultiByte(CP_UTF8,0,value.data(),(int)value.size(),out.data(),n,nullptr,nullptr);return out;}
static bool readUnicode(const wchar_t* address,std::wstring& value){if(!address){value.clear();return true;}int length=0;if(!readAt(address,-4,length)||length<0||length>32767)return false;value.resize(length);return !length||safeRead(address,value.data(),(size_t)length*2);}
static bool resolveNativeChannel(int index,void*& channel){if(index<0||index>65535||!noteEngine)return false;using Resolve=unsigned char(*)(int,unsigned char,void**);return ((Resolve)((char*)noteEngine+0xc05730))(index,0,&channel)&&channel;}
static bool samplePath(void* channel,std::wstring& path){void* sample=nullptr;wchar_t* filename=nullptr;return readAt(channel,0x330,sample)&&sample&&readAt(sample,0xac,filename)&&readUnicode(filename,path);}
struct HostString{
 wchar_t* value=nullptr;
 explicit HostString(const wchar_t* text,size_t size){using Length=void(*)(wchar_t**,int);((Length)((char*)noteEngine+0x14ad0))(&value,(int)size);if(size&&value)memcpy(value,text,size*2);}
 ~HostString(){if(value){using Clear=void(*)(wchar_t**);((Clear)((char*)noteEngine+0x12d60))(&value);}}
};
static Obj* nativeSampleInfo(Obj*,Obj* args){
 HMODULE py=GetModuleHandleW(L"python312.dll");auto parse=(int(*)(Obj*,const char*,...))GetProcAddress(py,"PyArg_ParseTuple");int index;
 if(!parse||!parse(args,"i",&index))return nullptr;NativeProjectLock lock;if(!lock.held)return noteError("PROJECT_BUSY");void* channel=nullptr;if(!resolveNativeChannel(index,channel))return noteError("INVALID_CHANNEL");
 std::wstring path;if(!samplePath(channel,path))return noteError("SAMPLE_LAYOUT_MISMATCH");return noteResult("{\"ok\":true,\"sample_path\":"+quote(toUtf8(path).c_str())+"}");
}
static Obj* nativeLoadFile(Obj*,Obj* args){
 HMODULE py=GetModuleHandleW(L"python312.dll");auto parse=(int(*)(Obj*,const char*,...))GetProcAddress(py,"PyArg_ParseTuple");auto wide=(wchar_t*(*)(Obj*,intptr_t*))GetProcAddress(py,"PyUnicode_AsWideCharString");auto free=(void(*)(void*))GetProcAddress(py,"PyMem_Free");int index;Obj* input=nullptr;
 if(!parse||!parse(args,"iU",&index,&input))return nullptr;intptr_t length=0;wchar_t* text=wide?wide(input,&length):nullptr;if(!text)return nullptr;std::wstring path(text,length);free(text);
 if(length<1||length>32767||path.find(L'\0')!=std::wstring::npos)return noteError("INVALID_FILE_PATH");DWORD attributes=GetFileAttributesW(path.c_str());if(attributes==INVALID_FILE_ATTRIBUTES||(attributes&FILE_ATTRIBUTE_DIRECTORY))return noteError("FILE_NOT_FOUND");
 size_t dot=path.find_last_of(L'.');if(dot==std::wstring::npos)return noteError("UNSUPPORTED_CHANNEL_FILE_TYPE");std::wstring suffix=path.substr(dot);for(auto& c:suffix)c=towlower(c);if(suffix!=L".wav"&&suffix!=L".flac"&&suffix!=L".ogg"&&suffix!=L".mp3"&&suffix!=L".aif"&&suffix!=L".aiff"&&suffix!=L".fst")return noteError("UNSUPPORTED_CHANNEL_FILE_TYPE");
 NativeProjectLock lock;if(!lock.held)return noteError("PROJECT_BUSY");void* channel=nullptr;if(!resolveNativeChannel(index,channel))return noteError("INVALID_CHANNEL");void* vmt=nullptr;void* method=nullptr;if(!readAt(channel,0,vmt)||!readAt(vmt,0x150,method)||method!=(void*)((char*)noteEngine+0xbff070))return noteError("CHANNEL_LOADER_MISMATCH");
 HostString filename(path.data(),path.size());if(!filename.value)return noteError("STRING_ALLOCATION_FAILED");
 using Load=void(*)(void*,wchar_t*,unsigned char,unsigned short,void*,double);
 // Suppress selection/group changes and automatic routing/color assignment.
 ((Load)method)(channel,filename.value,0,0x200|0x2000|0x4000,nullptr,-1.0);
 std::wstring actual;if(!samplePath(channel,actual))return noteError("SAMPLE_LAYOUT_MISMATCH");
 return noteResult("{\"ok\":true,\"sample_path\":"+quote(toUtf8(actual).c_str())+",\"requested_path\":"+quote(toUtf8(path).c_str())+"}");
}

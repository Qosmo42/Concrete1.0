// Native FL 26.1.7.5653 pattern note pool, accessed only on the host UI thread.
// Derived from the host's own note getter and Piano Roll conversion routines.
#include <array>
#include <algorithm>
#include <sstream>
#include <cstdint>
#include <cstring>
static HMODULE noteEngine=nullptr;
using NoteBytes=std::array<unsigned char,24>;
static bool safeRead(const void* address,void* output,SIZE_T size){SIZE_T read=0;return ReadProcessMemory(GetCurrentProcess(),address,output,size,&read)&&read==size;}
template<class T>static bool readAt(const void* base,ptrdiff_t offset,T& out){return safeRead((const char*)base+offset,&out,sizeof(out));}
static std::string memoryHash(const void* data,size_t length){
 BCRYPT_ALG_HANDLE alg=nullptr;BCRYPT_HASH_HANDLE hash=nullptr;DWORD count=0,size=0;std::string out;
 if(BCryptOpenAlgorithmProvider(&alg,BCRYPT_SHA256_ALGORITHM,nullptr,0)<0)return out;
 if(BCryptGetProperty(alg,BCRYPT_OBJECT_LENGTH,(PUCHAR)&size,sizeof(size),&count,0)>=0){std::vector<unsigned char>object(size);unsigned char digest[32];
  if(BCryptCreateHash(alg,&hash,object.data(),size,nullptr,0,0)>=0){
   if((!length||BCryptHashData(hash,(PUCHAR)data,(ULONG)length,0)>=0)&&BCryptFinishHash(hash,digest,32,0)>=0){const char* hex="0123456789abcdef";for(auto c:digest){out+=hex[c>>4];out+=hex[c&15];}}
   BCryptDestroyHash(hash);
  }
 }BCryptCloseAlgorithmProvider(alg,0);return out;
}
static Obj* noteResult(const std::string& text){HMODULE py=GetModuleHandleW(L"python312.dll");auto from=(FromString)GetProcAddress(py,"PyUnicode_FromString");return from?from(text.c_str()):nullptr;}
static Obj* noteError(const char* code){return noteResult(error(code));}
// The same native CRITICAL_SECTION used by FL's own Piano Roll apply routine.
// Never wait on the UI thread: a busy project is a structured retry-after-reread error.
struct NativeProjectLock{
 CRITICAL_SECTION* value=nullptr;bool held=false;
 NativeProjectLock(){void* pointer=nullptr;CRITICAL_SECTION copy{};if(noteEngine&&readAt(noteEngine,0x11e2008,pointer)&&pointer&&safeRead(pointer,&copy,sizeof(copy))){value=(CRITICAL_SECTION*)pointer;held=TryEnterCriticalSection(value)!=0;}}
 ~NativeProjectLock(){if(held)LeaveCriticalSection(value);}
};
struct NoteSnapshot{void* pool=nullptr;std::vector<NoteBytes> records;std::string fingerprint;};
static bool snapshotNotes(int pattern,NoteSnapshot& result){
 if(!noteEngine||pattern<1||pattern>999)return false;
 // GetNoteRecord's LEA table + (pattern * 192) + 0x28. Read-only: never allocates.
 if(!readAt(noteEngine,0x153fce0+(size_t)pattern*192+0x28,result.pool))return false;
 if(result.pool){int stride=0,count=0;void* data=nullptr;
  if(!readAt(result.pool,0x10,stride)||!readAt(result.pool,0x14,count)||!readAt(result.pool,8,data)||stride!=24||count<0||count>1000000)return false;
  result.records.resize(count);if(count&&!safeRead(data,result.records.data(),(size_t)count*24))return false;
 }
 result.fingerprint=memoryHash(result.records.data(),result.records.size()*24);return result.fingerprint.size()==64;
}
static bool channelGlobalIndex(int local,int& global){
 if(local==-1){global=-1;return true;}if(!noteEngine||local<0||local>65535)return false;
 using Resolve=unsigned char(*)(int,unsigned char,void**);auto resolve=(Resolve)((char*)noteEngine+0xc05730);void* channel=nullptr;
 if(!resolve(local,0,&channel)||!channel||!readAt(channel,0x794,global)||global<0||global>65535)return false;return true;
}
static uint16_t recordChannel(const NoteBytes& n){return (uint16_t)n[6]|((uint16_t)n[7]<<8);}
static std::string noteHex(const NoteBytes& n){const char* hex="0123456789abcdef";std::string out;out.reserve(48);for(auto c:n){out+=hex[c>>4];out+=hex[c&15];}return out;}
static Obj* nativeReadNotes(Obj*,Obj* args){
 HMODULE py=GetModuleHandleW(L"python312.dll");auto parse=(int(*)(Obj*,const char*,...))GetProcAddress(py,"PyArg_ParseTuple");int pattern,channel,offset,limit;
 if(!parse||!parse(args,"iiii",&pattern,&channel,&offset,&limit))return nullptr;
 if(pattern<1||pattern>999||offset<0||limit<1||limit>2048)return noteError("INVALID_NOTE_ARGUMENTS");
 int global=-1;if(!channelGlobalIndex(channel,global))return noteError("INVALID_CHANNEL");
 NativeProjectLock lock;if(!lock.held)return noteError("PROJECT_BUSY");
 NoteSnapshot snap;if(!snapshotNotes(pattern,snap))return noteError("NOTE_LAYOUT_MISMATCH");
 std::ostringstream out;out<<"{\"ok\":true,\"pattern\":"<<pattern<<",\"channel_global\":"<<global<<",\"fingerprint\":\""<<snap.fingerprint<<"\",\"total_pattern_notes\":"<<snap.records.size()<<",\"offset\":"<<offset<<",\"records\":[";
 int matching=0,emitted=0;for(size_t i=0;i<snap.records.size();i++){auto& record=snap.records[i];if(global>=0&&recordChannel(record)!=global)continue;
  if(matching++<offset||emitted>=limit)continue;if(emitted++)out<<",";out<<"{\"ordinal\":"<<i<<",\"raw\":\""<<noteHex(record)<<"\"}";
 }
 out<<"],\"total_matching_notes\":"<<matching<<"}";return noteResult(out.str());
}

static int hexValue(char c){if(c>='0'&&c<='9')return c-'0';if(c>='a'&&c<='f')return c-'a'+10;return -1;}
static int32_t notePosition(const NoteBytes& n){int32_t value;memcpy(&value,n.data(),4);return value;}
static bool sameNotes(std::vector<NoteBytes> a,std::vector<NoteBytes> b){std::sort(a.begin(),a.end());std::sort(b.begin(),b.end());return a==b;}
static bool fillPool(void* pool,const std::vector<NoteBytes>& records){
 using Clear=void(*)(void*);using Append=int(*)(void*,const void*);
 void* vtable=nullptr;void* append=nullptr;
 if(!readAt(pool,0,vtable)||!readAt(vtable,8,append)||append!=(void*)((char*)noteEngine+0xc60530))return false;
 auto clear=(Clear)((char*)noteEngine+0xedf090);auto add=(Append)append;
 clear(pool);
 auto ordered=records;std::stable_sort(ordered.begin(),ordered.end(),[](const NoteBytes&a,const NoteBytes&b){return notePosition(a)<notePosition(b);});
 // Host insertion finds the first equal timestamp; reverse equal-time groups to retain their order.
 for(size_t begin=0;begin<ordered.size();){size_t end=begin+1;while(end<ordered.size()&&notePosition(ordered[end])==notePosition(ordered[begin]))end++;
  for(size_t i=end;i>begin;i--)add(pool,ordered[i-1].data());begin=end;
 }
 using CountSelection=void(*)(void*);auto countSelection=(CountSelection)((char*)noteEngine+0xc60d20);countSelection(pool);
 return true;
}
static Obj* nativeWriteNotes(Obj*,Obj* args){
 HMODULE py=GetModuleHandleW(L"python312.dll");auto parse=(int(*)(Obj*,const char*,...))GetProcAddress(py,"PyArg_ParseTuple");int pattern,channel;const char* expected=nullptr;const char* encoded=nullptr;
 if(!parse||!parse(args,"iiss",&pattern,&channel,&expected,&encoded))return nullptr;
 if(pattern<1||pattern>999||channel<0||!expected||strlen(expected)!=64||!encoded)return noteError("INVALID_NOTE_ARGUMENTS");
 size_t bytes=strlen(encoded);if(bytes%48||bytes>768000)return noteError("INVALID_NOTE_ARGUMENTS");
 int global=-1;if(!channelGlobalIndex(channel,global))return noteError("INVALID_CHANNEL");
 NativeProjectLock lock;if(!lock.held)return noteError("PROJECT_BUSY");
 NoteSnapshot before;if(!snapshotNotes(pattern,before))return noteError("NOTE_LAYOUT_MISMATCH");
 if(before.fingerprint!=expected)return noteError("STALE_NOTE_POOL");
 std::vector<NoteBytes> replacement(bytes/48);for(size_t i=0;i<replacement.size();i++){
  auto& record=replacement[i];for(int j=0;j<24;j++){int a=hexValue(encoded[i*48+j*2]),b=hexValue(encoded[i*48+j*2+1]);if(a<0||b<0)return noteError("INVALID_NOTE_ENCODING");record[j]=(a<<4)|b;}
  record[6]=(unsigned char)global;record[7]=(unsigned char)(global>>8);
  int32_t position;uint32_t length;int16_t key;memcpy(&position,record.data(),4);memcpy(&length,record.data()+8,4);memcpy(&key,record.data()+12,2);
  uint32_t flags;memcpy(&flags,record.data()+4,4);
  if(position<0||(!length&&!(flags&0x4000))||length>2147483647u||position>2147483647-(int64_t)length||key<0||key>131||record[20]>128||record[21]>128||record[22]>128||record[23]>128||record[18]>128||record[16]>240||record[17]>14)return noteError("INVALID_NOTE_ENCODING");
 }
 std::vector<NoteBytes> oldTarget,merged;for(auto& n:before.records){if(recordChannel(n)==global)oldTarget.push_back(n);else merged.push_back(n);}
 if(sameNotes(oldTarget,replacement))return noteResult("{\"ok\":true,\"changed\":false,\"fingerprint\":\""+before.fingerprint+"\"}");
 merged.insert(merged.end(),replacement.begin(),replacement.end());if(merged.size()>100000)return noteError("NOTE_WRITE_LIMIT");
 void* pool=before.pool;
 if(!pool){using Create=void*(*)(int,unsigned char);auto create=(Create)((char*)noteEngine+0xed16a0);pool=create(pattern,0);}
 if(!pool)return noteError("NOTE_ALLOCATION_FAILED");
 if(!fillPool(pool,merged))return noteError("NOTE_MUTATION_LAYOUT_MISMATCH");
 NoteSnapshot after;if(!snapshotNotes(pattern,after)||!sameNotes(after.records,merged)){
  bool restored=fillPool(pool,before.records);NoteSnapshot rollback;restored=restored&&snapshotNotes(pattern,rollback)&&sameNotes(rollback.records,before.records);return noteResult(std::string("{\"ok\":false,\"error\":{\"code\":\"NOTE_READBACK_MISMATCH\"},\"restoration_attempted\":true,\"restoration_verified\":")+(restored?"true":"false")+"}");
 }
 using MarkChanged=void(*)(int);auto changed=(MarkChanged)((char*)noteEngine+0xdd54f0);changed(1);
 uint32_t dirty=0;bool dirtyVerified=readAt(noteEngine,0x12bc9f4,dirty)&&dirty==1;
 return noteResult("{\"dirty_notification_verified\":"+std::string(dirtyVerified?"true":"false")+",\"ok\":true,\"changed\":true,\"pattern\":"+std::to_string(pattern)+",\"channel_global\":"+std::to_string(global)+",\"written_notes\":"+std::to_string(replacement.size())+",\"preserved_other_notes\":"+std::to_string(before.records.size()-oldTarget.size())+",\"fingerprint\":\""+after.fingerprint+"\",\"verification\":\"native-pool-readback\"}");
}

static Obj* nativeAddSampler(Obj*,Obj*){
 if(!noteEngine)return noteError("ENGINE_NOT_AVAILABLE");NativeProjectLock lock;if(!lock.held)return noteError("PROJECT_BUSY");using Create=void*(*)(int,unsigned char,unsigned char);
 auto create=(Create)((char*)noteEngine+0xc041f0);void* channel=create(-1,0,0);if(!channel)return noteError("CHANNEL_CREATION_FAILED");
 int global=-1;if(!readAt(channel,0x794,global))return noteError("CHANNEL_READBACK_FAILED");
 return noteResult("{\"ok\":true,\"native_channel\":"+std::to_string(global)+"}");
}

static Obj* nativeInspectChannel(Obj*,Obj* args){
 HMODULE py=GetModuleHandleW(L"python312.dll");auto parse=(int(*)(Obj*,const char*,...))GetProcAddress(py,"PyArg_ParseTuple");int index;
 if(!parse||!parse(args,"i",&index))return nullptr;
 NativeProjectLock lock;if(!lock.held)return noteError("PROJECT_BUSY");void* channel=nullptr;
 using Resolve=unsigned char(*)(int,unsigned char,void**);if(index<0||index>65535||!((Resolve)((char*)noteEngine+0xc05730))(index,0,&channel)||!channel)return noteError("INVALID_CHANNEL");
 void* vmt=nullptr;void* load=nullptr;void* name=nullptr;int size=0;
 if(!readAt(channel,0,vmt)||!readAt(vmt,0x150,load)||!readAt(vmt,(size_t)-136,name)||!readAt(vmt,(size_t)-128,size))return noteError("CHANNEL_LAYOUT_MISMATCH");
 unsigned char length=0;if(!safeRead(name,&length,1)||length>200)return noteError("CHANNEL_LAYOUT_MISMATCH");std::string classname(length,'\0');if(!safeRead((char*)name+1,classname.data(),length))return noteError("CHANNEL_LAYOUT_MISMATCH");
 return noteResult("{\"ok\":true,\"class\":"+quote(classname.c_str())+",\"instance_size\":"+std::to_string(size)+",\"load_rva\":"+std::to_string((char*)load-(char*)noteEngine)+"}");
}

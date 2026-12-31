/* Sample of the reconstructed C for a real Cython-built AArch64 module.
 * Source module: tests/cython/mod.pyx
 * Target:        aarch64-linux-android (ELF64, EM_AARCH64)
 * Regenerate with:
 *   tests/cython/run_cython_tests.py --keep
 */
uint64_t PyInit_mod(void);
uint64_t __pyx_pymod_create(uint64_t arg1);
uint64_t __pyx_pymod_exec_mod(uint64_t arg1);
uint64_t Py_XDECREF(uint64_t arg1);
uint64_t __Pyx_CreateCodeObjects(void);
uint64_t __Pyx_InitAfterSharedUtility(void);
uint64_t __Pyx_CyFunction_New(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4, uint64_t arg5);
uint64_t __Pyx_AddTraceback(uint64_t arg1, uint64_t arg2, uint64_t arg3);
uint64_t __Pyx_FetchCommonTypeFromSpec(uint64_t arg1, uint64_t arg2, uint64_t arg3);
uint32_t __Pyx_VerifyCachedType(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4);
uint64_t __pyx_CommonTypesMetaclass_get_module(void);
uint64_t __Pyx_PyCode_New(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4, uint64_t arg5, uint64_t arg6);
uint64_t __Pyx_CyFunction_dealloc(uint64_t arg1);
uint64_t __Pyx_CyFunction_repr(uint64_t arg1);
uint64_t __Pyx_CyFunction_CallAsMethod(uint64_t arg1, uint64_t arg2, uint64_t arg3);
uint64_t __Pyx_CyFunction_traverse(uint64_t arg1, uint64_t arg2, uint64_t arg3);
uint32_t __Pyx_CyFunction_clear(void);
uint64_t __Pyx_PyMethod_New(uint64_t arg1, uint64_t arg2);
uint64_t __Pyx__CyFunction_clear(uint64_t arg1);
uint64_t PyTuple_GET_SIZE(uint64_t arg1);
uint64_t __Pyx_CyFunction_CallMethod(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4, uint64_t arg5);
uint64_t PyDict_GET_SIZE(uint64_t arg1);
uint64_t __Pyx_PyVectorcall_FastCallDict_kw(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4, uint64_t arg5);
uint64_t __Pyx_CyFunction_annotate_impl(uint64_t arg1);
uint64_t __Pyx_CyFunction_reduce(uint64_t arg1);
uint64_t __Pyx_CyFunction_get_annotations(uint64_t arg1);
uint64_t __Pyx_CyFunction_get_doc(uint64_t arg1);
uint32_t __Pyx_CyFunction_set_doc(uint64_t arg1, uint64_t arg2, uint64_t arg3);
uint64_t __Pyx_CyFunction_get_name(uint64_t arg1);
uint32_t __Pyx_CyFunction_set_name(uint64_t arg1, uint64_t arg2);
uint64_t __Pyx_CyFunction_get_qualname(uint64_t arg1);
uint32_t __Pyx_CyFunction_set_qualname(uint64_t arg1, uint64_t arg2);
uint64_t __Pyx_CyFunction_get_globals(uint64_t arg1);
uint64_t __Pyx_CyFunction_get_closure(void);
uint64_t __Pyx_CyFunction_get_code(uint64_t arg1);
uint64_t __Pyx_CyFunction_get_defaults(uint64_t arg1);
uint64_t __Pyx_CyFunction_set_defaults(uint64_t arg1, uint64_t arg2);
uint64_t __Pyx_CyFunction_get_kwdefaults(uint64_t arg1);
uint64_t __Pyx_CyFunction_set_kwdefaults(uint64_t arg1, uint64_t arg2);
uint64_t __Pyx_CyFunction_set_annotations(uint64_t arg1);
uint64_t __Pyx_CyFunction_get_annotate(uint64_t arg1);
uint64_t __Pyx_CyFunction_set_annotate(uint64_t arg1, uint64_t arg2);
uint64_t __Pyx_CyFunction_init_defaults(uint64_t arg1, uint64_t arg2);
uint64_t __Pyx_CyFunction_set_annotate_in_dict_if_exists(uint64_t arg1);
uint64_t PyCFunction_GET_FUNCTION(uint64_t arg1);
uint64_t PyCFunction_GET_SELF(uint64_t arg1);
uint64_t __Pyx_CyFunction_Vectorcall_NOARGS(uint64_t arg1, uint64_t arg2, uint64_t arg3);
uint64_t __Pyx_CyFunction_Vectorcall_O(uint64_t arg1, uint64_t arg2, uint64_t arg3);
uint64_t __Pyx_CyFunction_Vectorcall_FASTCALL_KEYWORDS_METHOD(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4, uint64_t arg5);
uint64_t __Pyx_CyFunction_Vectorcall_FASTCALL_KEYWORDS(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4);
uint64_t __pyx_pw_3mod_1add_ints(uint64_t arg1, uint64_t arg2, uint64_t arg3);
uint64_t __Pyx_ParseKeywords(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4, uint64_t arg5, uint64_t arg6, uint64_t arg7);
uint64_t __Pyx_PyLong_As_int(uint64_t arg1);
uint64_t __Pyx_ParseKeywordDict(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4, uint64_t arg5, uint64_t arg6);
uint64_t __Pyx_MatchKeywordArg(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4, uint64_t arg5);
uint64_t __Pyx_MatchKeywordArg_nostr(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4, uint64_t arg5);
uint32_t __Pyx_UnicodeKeywordsEqual(uint64_t arg1, uint64_t arg2);
uint64_t __Pyx_NonPyLong___Pyx_PyLong_As_int(uint64_t arg1);
uint64_t __Pyx_PyNumber_LongWrongResultType(uint64_t arg1);
uint64_t __pyx_pw_3mod_3sum_list(uint64_t arg1, uint64_t arg2);
uint64_t __Pyx_GetItemInt_Generic_size(uint64_t arg1, uint64_t arg2);
uint64_t __Pyx_NonPyLong___Pyx_PyLong_As_long(uint64_t arg1);
uint64_t __pyx_pw_3mod_5classify(uint64_t arg1, uint64_t arg2, uint64_t arg3);

extern uintptr_t PyArg_ValidateKeywordArguments(uintptr_t, ...);
extern uintptr_t PyBytes_AsString(uintptr_t, ...);
extern uintptr_t PyBytes_FromStringAndSize(uintptr_t, ...);
extern uintptr_t PyCMethod_New(uintptr_t, ...);
extern uintptr_t PyCallable_Check(uintptr_t, ...);
extern uintptr_t PyCode_NewEmpty(uintptr_t, ...);
extern uintptr_t PyDict_Contains(uintptr_t, ...);
extern uintptr_t PyDict_DelItem(uintptr_t, ...);
extern uintptr_t PyDict_GetItemString(uintptr_t, ...);
extern uintptr_t PyDict_GetItemWithError(uintptr_t, ...);
extern uintptr_t PyDict_New(uintptr_t, ...);
extern uintptr_t PyDict_Next(uintptr_t, ...);
extern uintptr_t PyDict_SetDefault(uintptr_t, ...);
extern uintptr_t PyDict_SetItem(uintptr_t, ...);
extern uintptr_t PyDict_SetItemString(uintptr_t, ...);
extern uintptr_t PyDict_Size(uintptr_t, ...);
extern uintptr_t PyErr_Clear(uintptr_t, ...);
extern uintptr_t PyErr_ExceptionMatches(uintptr_t, ...);
extern uintptr_t PyErr_Format(uintptr_t, ...);
extern uintptr_t PyErr_NoMemory(uintptr_t, ...);
extern uintptr_t PyErr_Occurred(uintptr_t, ...);
extern uintptr_t PyErr_SetString(uintptr_t, ...);
extern uintptr_t PyErr_WarnEx(uintptr_t, ...);
extern uintptr_t PyErr_WarnFormat(uintptr_t, ...);
extern uintptr_t PyException_SetTraceback(uintptr_t, ...);
extern uintptr_t PyFrame_New(uintptr_t, ...);
extern uintptr_t PyImport_AddModule(uintptr_t, ...);
extern uintptr_t PyImport_GetModuleDict(uintptr_t, ...);
extern uintptr_t PyInterpreterState_GetID(uintptr_t, ...);
extern uintptr_t PyLong_AsDouble(uintptr_t, ...);
extern uintptr_t PyLong_AsLong(uintptr_t, ...);
extern uintptr_t PyLong_FromLong(uintptr_t, ...);
extern uintptr_t PyLong_FromSsize_t(uintptr_t, ...);
extern uintptr_t PyMem_Free(uintptr_t, ...);
extern uintptr_t PyMem_Malloc(uintptr_t, ...);
extern uintptr_t PyMem_Realloc(uintptr_t, ...);
extern uintptr_t PyMethod_New(uintptr_t, ...);
extern uintptr_t PyModule_GetDict(uintptr_t, ...);
extern uintptr_t PyModule_NewObject(uintptr_t, ...);
extern uintptr_t PyNumber_InPlaceAdd(uintptr_t, ...);
extern uintptr_t PyOS_snprintf(uintptr_t, ...);
extern uintptr_t PyObject_ClearWeakRefs(uintptr_t, ...);
extern uintptr_t PyObject_GC_Del(uintptr_t, ...);
extern uintptr_t PyObject_GC_Track(uintptr_t, ...);
extern uintptr_t PyObject_GC_UnTrack(uintptr_t, ...);
extern uintptr_t PyObject_GetAttrString(uintptr_t, ...);
extern uintptr_t PyObject_Hash(uintptr_t, ...);
extern uintptr_t PyObject_RichCompareBool(uintptr_t, ...);
extern uintptr_t PyObject_SetAttr(uintptr_t, ...);
extern uintptr_t PyObject_SetAttrString(uintptr_t, ...);
extern uintptr_t PyObject_VectorcallDict(uintptr_t, ...);
extern uintptr_t PyTraceBack_Here(uintptr_t, ...);
extern uintptr_t PyTuple_GetItem(uintptr_t, ...);
extern uintptr_t PyTuple_New(uintptr_t, ...);
extern uintptr_t PyTuple_Pack(uintptr_t, ...);
extern uintptr_t PyType_FromMetaclass(uintptr_t, ...);
extern uintptr_t PyUnicode_DecodeUTF8(uintptr_t, ...);
extern uintptr_t PyUnicode_FromString(uintptr_t, ...);
extern uintptr_t PyUnicode_FromStringAndSize(uintptr_t, ...);
extern uintptr_t PyUnicode_InternFromString(uintptr_t, ...);
extern uintptr_t PyUnicode_InternInPlace(uintptr_t, ...);
extern uintptr_t PyUnstable_Code_NewWithPosOnlyArgs(uintptr_t, ...);
extern uintptr_t Py_EnterRecursiveCall(uintptr_t, ...);
extern uintptr_t Py_LeaveRecursiveCall(uintptr_t, ...);
extern uintptr_t _PyObject_GC_New(uintptr_t, ...);
extern uintptr_t _PyObject_GetDictPtr(uintptr_t, ...);
extern uintptr_t _PyObject_VisitManagedDict(uintptr_t, ...);
extern uintptr_t _PyThreadState_UncheckedGet(uintptr_t, ...);
extern uintptr_t _Py_Dealloc(uintptr_t, ...);
extern uintptr_t __assert_fail(uintptr_t, ...);
extern uintptr_t memcmp(uintptr_t, ...);
extern uintptr_t memset(uintptr_t, ...);
extern uintptr_t strrchr(uintptr_t, ...);
extern uintptr_t sub_106496(uintptr_t, ...);

uint64_t PyInit_mod(void)
{
}
uint32_t __Pyx_VerifyCachedType(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4);
uint64_t __pyx_CommonTypesMetaclass_get_module(void);
uint64_t __Pyx_PyCode_New(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4, uint64_t arg5, uint64_t arg6);
uint64_t __Pyx_CyFunction_dealloc(uint64_t arg1);
uint64_t __Pyx_CyFunction_repr(uint64_t arg1);
uint64_t __Pyx_CyFunction_CallAsMethod(uint64_t arg1, uint64_t arg2, uint64_t arg3);
uint64_t __Pyx_CyFunction_traverse(uint64_t arg1, uint64_t arg2, uint64_t arg3);
uint32_t __Pyx_CyFunction_clear(void);
uint64_t __Pyx_PyMethod_New(uint64_t arg1, uint64_t arg2);
uint64_t __Pyx__CyFunction_clear(uint64_t arg1);
uint64_t PyTuple_GET_SIZE(uint64_t arg1);
uint64_t __Pyx_CyFunction_CallMethod(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4, uint64_t arg5);
uint64_t PyDict_GET_SIZE(uint64_t arg1);
uint64_t __Pyx_PyVectorcall_FastCallDict_kw(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4, uint64_t arg5);
uint64_t __Pyx_CyFunction_annotate_impl(uint64_t arg1);
uint64_t __Pyx_CyFunction_reduce(uint64_t arg1);
uint64_t __Pyx_CyFunction_get_annotations(uint64_t arg1);
uint64_t __Pyx_CyFunction_get_doc(uint64_t arg1);
uint32_t __Pyx_CyFunction_set_doc(uint64_t arg1, uint64_t arg2, uint64_t arg3);
uint64_t __Pyx_CyFunction_get_name(uint64_t arg1);
uint32_t __Pyx_CyFunction_set_name(uint64_t arg1, uint64_t arg2);
uint64_t __Pyx_CyFunction_get_qualname(uint64_t arg1);
uint32_t __Pyx_CyFunction_set_qualname(uint64_t arg1, uint64_t arg2);
uint64_t __Pyx_CyFunction_get_globals(uint64_t arg1);
uint64_t __Pyx_CyFunction_get_closure(void);
uint64_t __Pyx_CyFunction_get_code(uint64_t arg1);
uint64_t __Pyx_CyFunction_get_defaults(uint64_t arg1);
uint64_t __Pyx_CyFunction_set_defaults(uint64_t arg1, uint64_t arg2);
uint64_t __Pyx_CyFunction_get_kwdefaults(uint64_t arg1);
uint64_t __Pyx_CyFunction_set_kwdefaults(uint64_t arg1, uint64_t arg2);
uint64_t __Pyx_CyFunction_set_annotations(uint64_t arg1);
uint64_t __Pyx_CyFunction_get_annotate(uint64_t arg1);
uint64_t __Pyx_CyFunction_set_annotate(uint64_t arg1, uint64_t arg2);
uint64_t __Pyx_CyFunction_init_defaults(uint64_t arg1, uint64_t arg2);
uint64_t __Pyx_CyFunction_set_annotate_in_dict_if_exists(uint64_t arg1);
uint64_t PyCFunction_GET_FUNCTION(uint64_t arg1);
uint64_t PyCFunction_GET_SELF(uint64_t arg1);
uint64_t __Pyx_CyFunction_Vectorcall_NOARGS(uint64_t arg1, uint64_t arg2, uint64_t arg3);
uint64_t __Pyx_CyFunction_Vectorcall_O(uint64_t arg1, uint64_t arg2, uint64_t arg3);
uint64_t __Pyx_CyFunction_Vectorcall_FASTCALL_KEYWORDS_METHOD(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4, uint64_t arg5);
uint64_t __Pyx_CyFunction_Vectorcall_FASTCALL_KEYWORDS(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4);
uint64_t __pyx_pw_3mod_1add_ints(uint64_t arg1, uint64_t arg2, uint64_t arg3);
uint64_t __Pyx_ParseKeywords(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4, uint64_t arg5, uint64_t arg6, uint64_t arg7);
uint64_t __Pyx_PyLong_As_int(uint64_t arg1);
uint64_t __Pyx_ParseKeywordDict(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4, uint64_t arg5, uint64_t arg6);
uint64_t __Pyx_MatchKeywordArg(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4, uint64_t arg5);
uint64_t __Pyx_MatchKeywordArg_nostr(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4, uint64_t arg5);
uint32_t __Pyx_UnicodeKeywordsEqual(uint64_t arg1, uint64_t arg2);
uint64_t __Pyx_NonPyLong___Pyx_PyLong_As_int(uint64_t arg1);
uint64_t __Pyx_PyNumber_LongWrongResultType(uint64_t arg1);
uint64_t __pyx_pw_3mod_3sum_list(uint64_t arg1, uint64_t arg2);
uint64_t __Pyx_GetItemInt_Generic_size(uint64_t arg1, uint64_t arg2);
uint64_t __Pyx_NonPyLong___Pyx_PyLong_As_long(uint64_t arg1);
uint64_t __pyx_pw_3mod_5classify(uint64_t arg1, uint64_t arg2, uint64_t arg3);

extern uintptr_t PyArg_ValidateKeywordArguments(uintptr_t, ...);
extern uintptr_t PyBytes_AsString(uintptr_t, ...);
extern uintptr_t PyBytes_FromStringAndSize(uintptr_t, ...);
extern uintptr_t PyCMethod_New(uintptr_t, ...);
extern uintptr_t PyCallable_Check(uintptr_t, ...);
extern uintptr_t PyCode_NewEmpty(uintptr_t, ...);
extern uintptr_t PyDict_Contains(uintptr_t, ...);
extern uintptr_t PyDict_DelItem(uintptr_t, ...);
extern uintptr_t PyDict_GetItemString(uintptr_t, ...);
extern uintptr_t PyDict_GetItemWithError(uintptr_t, ...);
extern uintptr_t PyDict_New(uintptr_t, ...);
extern uintptr_t PyDict_Next(uintptr_t, ...);
extern uintptr_t PyDict_SetDefault(uintptr_t, ...);
extern uintptr_t PyDict_SetItem(uintptr_t, ...);
extern uintptr_t PyDict_SetItemString(uintptr_t, ...);
extern uintptr_t PyDict_Size(uintptr_t, ...);
extern uintptr_t PyErr_Clear(uintptr_t, ...);
extern uintptr_t PyErr_ExceptionMatches(uintptr_t, ...);
extern uintptr_t PyErr_Format(uintptr_t, ...);
extern uintptr_t PyErr_NoMemory(uintptr_t, ...);
extern uintptr_t PyErr_Occurred(uintptr_t, ...);
extern uintptr_t PyErr_SetString(uintptr_t, ...);
extern uintptr_t PyErr_WarnEx(uintptr_t, ...);
extern uintptr_t PyErr_WarnFormat(uintptr_t, ...);
extern uintptr_t PyException_SetTraceback(uintptr_t, ...);
extern uintptr_t PyFrame_New(uintptr_t, ...);
extern uintptr_t PyImport_AddModule(uintptr_t, ...);
extern uintptr_t PyImport_GetModuleDict(uintptr_t, ...);
extern uintptr_t PyInterpreterState_GetID(uintptr_t, ...);
extern uintptr_t PyLong_AsDouble(uintptr_t, ...);
extern uintptr_t PyLong_AsLong(uintptr_t, ...);
extern uintptr_t PyLong_FromLong(uintptr_t, ...);
extern uintptr_t PyLong_FromSsize_t(uintptr_t, ...);
extern uintptr_t PyMem_Free(uintptr_t, ...);
extern uintptr_t PyMem_Malloc(uintptr_t, ...);
extern uintptr_t PyMem_Realloc(uintptr_t, ...);
extern uintptr_t PyMethod_New(uintptr_t, ...);
extern uintptr_t PyModule_GetDict(uintptr_t, ...);
extern uintptr_t PyModule_NewObject(uintptr_t, ...);
extern uintptr_t PyNumber_InPlaceAdd(uintptr_t, ...);
extern uintptr_t PyOS_snprintf(uintptr_t, ...);
extern uintptr_t PyObject_ClearWeakRefs(uintptr_t, ...);
extern uintptr_t PyObject_GC_Del(uintptr_t, ...);
extern uintptr_t PyObject_GC_Track(uintptr_t, ...);
extern uintptr_t PyObject_GC_UnTrack(uintptr_t, ...);
extern uintptr_t PyObject_GetAttrString(uintptr_t, ...);
extern uintptr_t PyObject_Hash(uintptr_t, ...);
extern uintptr_t PyObject_RichCompareBool(uintptr_t, ...);
extern uintptr_t PyObject_SetAttr(uintptr_t, ...);
extern uintptr_t PyObject_SetAttrString(uintptr_t, ...);
extern uintptr_t PyObject_VectorcallDict(uintptr_t, ...);
extern uintptr_t PyTraceBack_Here(uintptr_t, ...);
extern uintptr_t PyTuple_GetItem(uintptr_t, ...);
extern uintptr_t PyTuple_New(uintptr_t, ...);
extern uintptr_t PyTuple_Pack(uintptr_t, ...);
extern uintptr_t PyType_FromMetaclass(uintptr_t, ...);
extern uintptr_t PyUnicode_DecodeUTF8(uintptr_t, ...);
extern uintptr_t PyUnicode_FromString(uintptr_t, ...);
extern uintptr_t PyUnicode_FromStringAndSize(uintptr_t, ...);
extern uintptr_t PyUnicode_InternFromString(uintptr_t, ...);
extern uintptr_t PyUnicode_InternInPlace(uintptr_t, ...);
extern uintptr_t PyUnstable_Code_NewWithPosOnlyArgs(uintptr_t, ...);
extern uintptr_t Py_EnterRecursiveCall(uintptr_t, ...);
extern uintptr_t Py_LeaveRecursiveCall(uintptr_t, ...);
extern uintptr_t _PyObject_GC_New(uintptr_t, ...);
extern uintptr_t _PyObject_GetDictPtr(uintptr_t, ...);
extern uintptr_t _PyObject_VisitManagedDict(uintptr_t, ...);
extern uintptr_t _PyThreadState_UncheckedGet(uintptr_t, ...);
extern uintptr_t _Py_Dealloc(uintptr_t, ...);
extern uintptr_t __assert_fail(uintptr_t, ...);
extern uintptr_t memcmp(uintptr_t, ...);
extern uintptr_t memset(uintptr_t, ...);
extern uintptr_t strrchr(uintptr_t, ...);
extern uintptr_t sub_106496(uintptr_t, ...);

uint64_t PyInit_mod(void)
{
}
uint32_t __Pyx_VerifyCachedType(uint64_t arg1, uint64_t arg2, uint64_t arg3, uint64_t arg4)
{
    uint8_t tmp4;
    int64_t reg_x9;  /* register, not provably initialised */
    int64_t tmp15;

    tmp4 = *(uint8_t *)((*(uint64_t *)((arg1 + 8)) + 171));
    reg_x9 = (uint64_t)tmp4;
    if ((int32_t)(((uint32_t)tmp4 >> 7) & 1) != 0) {
        if ((int64_t)arg3 == 0) {
L5:;
            return 0;
        } else {
            tmp15 = *(uint64_t *)((arg1 + 32));
            reg_x9 = *(uint64_t *)((arg1 + 32));
            if ((int64_t)((arg3 >> 63) & 1) != 0) {
                if ((int64_t)tmp15 >= (int64_t)-((uint64_t)arg3)) {
                    goto L5;
                } else {
L7:;
                    arg2 = 11332;
L8:;
                    arg1 = PyBytes_AsString(*(uint64_t *)(*(uint64_t *)(0x2a1a0ULL)), arg2, arg2);
                    return 0xffffffffULL;
                }
            } else {
                if ((int64_t)tmp15 != (int64_t)arg3) {
                    goto L7;
                } else {
                    goto L5;
                }
            }
        }
    } else {
        arg2 = 13292;
        reg_x9 = (uint64_t)tmp4;
        goto L8;
    }
}

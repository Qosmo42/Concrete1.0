/* The part of QNX 6.5's USB client library (libusbdi.so.2) used here: our own declarations, for interoperability. No QNX code. */
#ifndef USBDI_H
#define USBDI_H
typedef unsigned char u8; typedef unsigned short u16; typedef unsigned int u32;
typedef struct { u32 vendor, device, dclass, subclass, protocol; } usbd_ident;
typedef struct { u8 path, devno; u16 generation; usbd_ident ident; u32 config, iface, alternate; } usbd_instance;
struct usbd_connection; struct usbd_device; struct usbd_pipe; struct usbd_urb; struct usbd_desc_node;
typedef struct {
    u32 nentries;
    void (*insertion)(struct usbd_connection*, usbd_instance*);
    void (*removal)(struct usbd_connection*, usbd_instance*);
    void (*event)(struct usbd_connection*, usbd_instance*, u16);
} usbd_funcs;
typedef struct {
    const char* path; u16 vusb, vusbd; u32 flags; int argc; char** argv; u32 evtbufsz;
    usbd_ident* ident; usbd_funcs* funcs; u16 connect_wait; u8 evtprio, pad; u32 reserved[6];
} usbd_connect_parm;
_Static_assert(sizeof(usbd_instance) == 36, "instance");
_Static_assert(__builtin_offsetof(usbd_connect_parm, connect_wait) == 0x20, "parm");
enum { URB_DIR_IN = 1, URB_DIR_OUT = 2, URB_SHORT_XFER_OK = 4, USB_DESC_DEVICE = 1, USB_DESC_ENDPOINT = 5 };
#define USBD_ANY 0xffffffffu
int usbd_connect(usbd_connect_parm*, struct usbd_connection**);
int usbd_disconnect(struct usbd_connection*);
int usbd_attach(struct usbd_connection*, usbd_instance*, u32 extra, struct usbd_device**);
int usbd_detach(struct usbd_device*);
void* usbd_parse_descriptors(struct usbd_device*, struct usbd_desc_node*, u32 type, int index, struct usbd_desc_node**);
int usbd_open_pipe(struct usbd_device*, void* desc, struct usbd_pipe**);
int usbd_close_pipe(struct usbd_pipe*);
struct usbd_urb* usbd_alloc_urb(struct usbd_urb*);
int usbd_free_urb(struct usbd_urb*);
void* usbd_alloc(u32);
void usbd_free(void*);
int usbd_setup_vendor(struct usbd_urb*, u32 flags, u16 request, u16 rtype, u16 value, u16 index, void*, u32 len);
int usbd_setup_bulk(struct usbd_urb*, u32 flags, void*, u32 len);
int usbd_abort_pipe(struct usbd_pipe*);
int usbd_select_interface(struct usbd_device*, u8 iface, u8 alternate);
void* usbd_interface_descriptor(struct usbd_device*, u8 config, u8 iface, u8 alternate, struct usbd_desc_node**);
typedef void (*usbd_done)(struct usbd_urb*, struct usbd_pipe*, void*);
int usbd_io(struct usbd_urb*, struct usbd_pipe*, usbd_done func, void* handle, u32 timeout_ms);
int usbd_urb_status(struct usbd_urb*, u32* status, u32* len);
#endif

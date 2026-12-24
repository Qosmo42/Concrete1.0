/* lwIP for carlink: no threads, IPv6 only, a TCP client or two */
#ifndef LWIPOPTS_H
#define LWIPOPTS_H
#define NO_SYS 1
#define SYS_LIGHTWEIGHT_PROT 0
#define LWIP_NETCONN 0
#define LWIP_SOCKET 0
#define MEM_LIBC_MALLOC 1
#define MEMP_MEM_MALLOC 1
#define MEM_ALIGNMENT 4
#define LWIP_SINGLE_NETIF 1
#ifdef NBT_AA_WPP   /* wireless Android Auto over Bluetooth: the phone connects to our IPv4 address (192.168.77.1:5288) */
#define LWIP_IPV4 1
#define LWIP_ARP 1
#define LWIP_ICMP 1
#define ARP_TABLE_SIZE 8
#define IP_REASSEMBLY 0
#define IP_FRAG 0
#define LWIP_IGMP 0
#define LWIP_ACD 0
#else
#define LWIP_IPV4 0
#define LWIP_ARP 0
#endif
#define LWIP_IPV6 1
#define LWIP_ETHERNET 1
#define LWIP_ICMP6 1
#define LWIP_IPV6_MLD 0
#define LWIP_IPV6_AUTOCONFIG 0
#define LWIP_IPV6_DHCP6 0
#define LWIP_IPV6_SEND_ROUTER_SOLICIT 0
#define LWIP_IPV6_DUP_DETECT_ATTEMPTS 0
#define LWIP_ND6_ALLOW_RA_UPDATES 0
#define LWIP_IPV6_FRAG 0
#define LWIP_IPV6_REASS 0
#define LWIP_DNS 0
#define LWIP_DHCP 0
#define LWIP_RAW 0
#define LWIP_UDP 0
#define LWIP_TCP 1
#define LWIP_NETIF_LOOPBACK 0
#define LWIP_HAVE_LOOPIF 0
#define LWIP_STATS 0
#define TCP_MSS 1440
#define TCP_WND 32768
#define TCP_SND_BUF 32768
#define TCP_SND_QUEUELEN 64
#define PBUF_POOL_BUFSIZE 1600
#endif

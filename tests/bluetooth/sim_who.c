/* The real btlink.c (mode "w") with the NBT's answers as they were in the car; the addresses are made up.
 * sim <who is connected, letters>: i iPhone, a Android, b the same Android connected anew (without 4DE17A00), A Android while aabt has borrowed
 * 'IAP', I the same iPhone then (its service by number), m a Mac, n the NBT does not know the services yet, x no answer */
#include <stdio.h>
#include <string.h>
#include <stdlib.h>
static const char *sc; static char ans[2500];
#define GEN "'00001801-0000-1000-8000-00805F9B34FB', "
static const char *services(char c)
{
    switch (c) {
    case 'i': return GEN "'1FF31936-572E-4B36-A2BF-B2409B1AA6F4', 'MAP_ACCESS_SERVER', 'PAN_NAP', '02030302-1D19-415F-86F2-22A2106A0A77', 'IAP', 'AVRCP', 'A2DP_SOURCE', 'PBAP_SERVER', 'HFPGW', '00001203-0000-1000-8000-00805F9B34FB', 'DID', 'SDP', '00000000-0000-1000-8000-00805F9B34FB'";
    case 'I': return GEN "'MAP_ACCESS_SERVER', '00000000-deca-fade-deca-deafdecacafe', 'AVRCP', 'A2DP_SOURCE', 'PBAP_SERVER', 'HFPGW', 'DID'";
    case 'a': return GEN "'00001800-0000-1000-8000-00805F9B34FB', 'A2DP_SOURCE', 'AVRCP', 'HSPGW', '00001203-0000-1000-8000-00805F9B34FB', 'HFPGW', 'PAN_NAP', 'PAN_PANU', 'PBAP_SERVER', 'MAP_ACCESS_SERVER', 'OPP_SERVER', 'SAP', '00001204-0000-1000-8000-00805F9B34FB', 'DID', '4DE17A00-52CB-11E6-BDF4-0800200C9A66'";
    case 'A': return GEN "'A2DP_SOURCE', 'AVRCP', 'HSPGW', 'HFPGW', 'PBAP_SERVER', 'MAP_ACCESS_SERVER', 'OPP_SERVER', 'SAP', 'DID', 'IAP'";
    case 'b': return GEN "'00001800-0000-1000-8000-00805F9B34FB', 'A2DP_SOURCE', 'AVRCP', 'HSPGW', '00001203-0000-1000-8000-00805F9B34FB', 'HFPGW', 'PAN_NAP', 'PAN_PANU', 'PBAP_SERVER', 'MAP_ACCESS_SERVER', 'SAP', '00001204-0000-1000-8000-00805F9B34FB', 'OPP_SERVER', 'DID'";
    case 'm': return "'A2DP_SOURCE', 'AVRCP', 'HFPGW', 'DID'";
    }
    return "";
}
int s_open(const char *p, int f, ...) { (void)f; return strcmp(p, "/dev/scp_pss") ? -1 : 50; }
int s_write(int fd, const void *b, unsigned n)
{
    char m[500]; int id, i, k; char *p;
    (void)fd; snprintf(m, sizeof m, "%.*s", (int)n, (const char *)b); ans[0] = 0;
    if (sscanf(m, "CALL NBTWL:%d", &id) != 1) return (int)n;
    if (strchr(sc, 'x')) return (int)n;
    if (strstr(m, "RadioStatusGet")) {
        k = snprintf(ans, sizeof ans, "RESP NBTWL:%d BSS_GAP_RadioStatusGet address_list={", id);
        for (i = 0; sc[i] && sc[i] != '-'; ++i) k += snprintf(ans + k, sizeof ans - k, "%s'0%d:aB:22:33:44:55'", i ? ", " : " ", i);
        snprintf(ans + k, sizeof ans - k, " } connection_role_list={ } error=BSS_GAP_ERROR_NONE;");
    } else if ((p = strstr(m, "ServiceListGet address='0"))) {
        i = p[25] - '0';
        snprintf(ans, sizeof ans, "RESP NBTWL:%d BSS_GAP_ServiceListGet address='0%d:AB:22:33:44:55' service_list={ %s } connection_state_list={ } profile_list={ 'OPP', 'IAP' } error=BSS_GAP_ERROR_NONE;", id, i, services(sc[i]));
    } else { printf("UNEXPECTED CALL %s\n", m); exit(99); }
    return (int)n;
}
int s_read(int fd, void *b, unsigned n) { (void)fd; if (!ans[0]) return -1; if (strlen(ans) > n) { printf("THE ANSWER DOES NOT FIT %u\n", n); exit(98); } strcpy(b, ans); return (int)strlen(ans); }
unsigned s_delay(unsigned x) { (void)x; return 0; }
static int s_err; int *s_errno(void) { return &s_err; }
int b_main(int, char **);
int main(int c, char **a) { char *v[] = { "btlink", "-", "w", 0 }; (void)c; sc = a[1]; return b_main(3, v); }

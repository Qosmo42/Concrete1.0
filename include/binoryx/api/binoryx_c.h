/* BINORYX — stable C ABI.
 *
 * This is the only interface the Python package uses. Every function is
 * exception-free across the boundary: C++ exceptions are caught inside and
 * reported as result codes.
 *
 * SPDX-License-Identifier: MIT
 */
#ifndef BINORYX_C_H
#define BINORYX_C_H

#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct binoryx_context binoryx_context;

typedef struct binoryx_result {
    int ok;
    const char *error_code;     /* "" when ok */
    const char *error_message;
    const char *c_source;       /* reconstructed translation unit */
    const char *arch;
    const char *format;
    double elapsed_ms;
    size_t functions_total;
    size_t functions_complete;
    size_t instructions_total;
    int warnings;
    int errors;
    double coverage;
    double mean_confidence;
    /* Symbol-free discovery pass (0 when it did not run). */
    size_t functions_discovered;
    double discovery_ms;
    int discovery_deadline_hit;
    int discovery_capped;
    void *opaque;               /* internal, do not touch */
} binoryx_result;

/* Creates a decompiler context. Never returns NULL except on OOM. */
binoryx_context *binoryx_create(void);
void binoryx_destroy(binoryx_context *ctx);

/* Options: "arch", "format", "optimization", "symbols", "jobs", "annotate",
 * "verify", "max_functions", "discovery_timeout", "discover".
 * Returns 0 on success, -1 on unknown option or bad value. */
int binoryx_set_option(binoryx_context *ctx, const char *key, const char *value);

// Called once per finished function: (done, total, user). Never writes to stdout.
typedef void (*binoryx_progress_fn)(int done, int total, void *user);
void binoryx_set_progress(binoryx_context *ctx, binoryx_progress_fn fn, void *user);

/* Runs the pipeline. `output_file` may be NULL to keep the source in memory.
 * Returns NULL only on OOM; check result->ok for success. */
binoryx_result *binoryx_decompile(binoryx_context *ctx, const char *input_file, const char *output_file);
void binoryx_result_free(binoryx_result *res);

/* JSON views (UTF-8, NUL terminated, owned by the result or static). */
const char *binoryx_result_json(const binoryx_result *res);   /* functions + diagnostics */
const char *binoryx_capabilities_json(void);

const char *binoryx_version(void);


#ifdef __cplusplus
}
#endif

#endif /* BINORYX_C_H */

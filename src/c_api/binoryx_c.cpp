// BINORYX — C ABI implementation.
// SPDX-License-Identifier: MIT

#include "binoryx/api/binoryx_c.h"

#include <cstdlib>
#include <deque>
#include <cstring>
#include <new>
#include <sstream>
#include <string>
#include <vector>

#include "binoryx/decompiler/decompiler.hpp"

struct binoryx_context {
    binoryx::DecompileOptions opts;
    std::string last_error;
};

namespace {

std::string json_escape(const std::string& s) {
    std::string out;
    out.reserve(s.size() + 8);
    for (char c : s) {
        switch (c) {
            case '"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (static_cast<unsigned char>(c) < 0x20) {
                    char buf[8];
                    snprintf(buf, sizeof(buf), "\\u%04x", c);
                    out += buf;
                } else {
                    out.push_back(c);
                }
        }
    }
    return out;
}

std::string quote(const std::string& s) { return "\"" + json_escape(s) + "\""; }

struct Owned {
    // A deque keeps element addresses stable, so the const char* handed to the
    // caller stays valid while more strings are added.
    std::deque<std::string> strings;
    std::string json;
};

const char* keep(Owned& o, std::string s) {
    o.strings.push_back(std::move(s));
    return o.strings.back().c_str();
}

}  // namespace

extern "C" {

binoryx_context* binoryx_create(void) {
    try {
        return new binoryx_context();
    } catch (...) {
        return nullptr;
    }
}

void binoryx_destroy(binoryx_context* ctx) { delete ctx; }

void binoryx_set_progress(binoryx_context* ctx, binoryx_progress_fn fn, void* user) {
    if (!ctx) return;
    if (!fn) {
        ctx->opts.progress = nullptr;
        return;
    }
    ctx->opts.progress = [fn, user](int done, int total) { fn(done, total, user); };
}

int binoryx_set_option(binoryx_context* ctx, const char* key, const char* value) {
    if (!ctx || !key || !value) return -1;
    const std::string k(key), v(value);
    try {
        if (k == "arch") ctx->opts.arch = v;
        else if (k == "format") ctx->opts.format = v;
        else if (k == "optimization") ctx->opts.optimization = v;
        else if (k == "symbols") ctx->opts.symbols = v;
        else if (k == "jobs") ctx->opts.jobs = std::max(1, std::atoi(value));
        else if (k == "max_functions") ctx->opts.max_functions = size_t(std::max(0, std::atoi(value)));
        else if (k == "discovery_timeout") {
            const double v2 = std::atof(value);
            ctx->opts.discovery_timeout_s = v2 > 0 ? v2 : 0.0;   // 0 = scaled
        }
        else if (k == "discovery_enabled")
            ctx->opts.discovery_enabled = !(v == "0" || v == "false");
        else if (k == "discover") ctx->opts.force_discovery = (v == "1" || v == "true");
        else if (k == "annotate") ctx->opts.annotate = (v == "1" || v == "true");
        else if (k == "verify") ctx->opts.verify = (v == "1" || v == "true");
        else return -1;
    } catch (...) {
        return -1;
    }
    return 0;
}

binoryx_result* binoryx_decompile(binoryx_context* ctx, const char* input_file, const char* output_file) {
    binoryx_result* res = nullptr;
    try {
        res = new binoryx_result();
        std::memset(res, 0, sizeof(binoryx_result));
    } catch (...) {
        return nullptr;
    }
    auto* owned = new (std::nothrow) Owned();
    if (!owned) {
        delete res;
        return nullptr;
    }
    try {
        if (!ctx || !input_file) {
            res->ok = 0;
            res->error_code = keep(*owned, "api.bad_argument");
            res->error_message = keep(*owned, "context and input file are required");
            res->opaque = owned;
            return res;
        }
        binoryx::DecompileOptions opts = ctx->opts;
        opts.input_file = input_file;
        if (output_file) opts.output_file = output_file;
        binoryx::DecompileResult r = binoryx::decompile(opts);

        res->ok = r.ok ? 1 : 0;
        res->error_code = keep(*owned, r.error_code);
        res->error_message = keep(*owned, r.error_message);
        res->c_source = keep(*owned, r.c_source);
        res->arch = keep(*owned, r.arch);
        res->format = keep(*owned, r.format);
        res->elapsed_ms = r.stats.elapsed_ms;
        res->functions_total = r.stats.functions_total;
        res->functions_complete = r.stats.functions_complete;
        res->instructions_total = r.stats.instructions_total;
        res->warnings = r.stats.warnings;
        res->errors = r.stats.errors;
        res->coverage = r.stats.coverage;
        res->mean_confidence = r.stats.mean_confidence;
        res->functions_discovered = r.stats.functions_discovered;
        res->discovery_ms = r.stats.discovery_ms;
        res->discovery_deadline_hit = r.stats.discovery_deadline_hit ? 1 : 0;
        res->discovery_capped = r.stats.discovery_capped ? 1 : 0;

        std::ostringstream js;
        js << "{\"arch\":" << quote(r.arch) << ",\"format\":" << quote(r.format)
           << ",\"stats\":{\"elapsed_ms\":" << r.stats.elapsed_ms
           << ",\"functions_total\":" << r.stats.functions_total
           << ",\"functions_complete\":" << r.stats.functions_complete
           << ",\"instructions_total\":" << r.stats.instructions_total
           << ",\"warnings\":" << r.stats.warnings << ",\"errors\":" << r.stats.errors
           << ",\"coverage\":" << r.stats.coverage
           << ",\"mean_confidence\":" << r.stats.mean_confidence
           << ",\"functions_discovered\":" << r.stats.functions_discovered
           << ",\"discovery_ms\":" << r.stats.discovery_ms
           << ",\"discovery_deadline_hit\":" << (r.stats.discovery_deadline_hit ? "true" : "false")
           << ",\"discovery_capped\":" << (r.stats.discovery_capped ? "true" : "false")
           << "},\"functions\":[";
        for (size_t i = 0; i < r.functions.size(); ++i) {
            const auto& f = r.functions[i];
            if (i) js << ",";
            js << "{\"name\":" << quote(f.name) << ",\"address\":" << f.address
               << ",\"size\":" << f.size << ",\"instructions\":" << f.instructions
               << ",\"complete\":" << (f.complete ? "true" : "false")
               << ",\"note\":" << quote(f.note) << ",\"signature\":" << quote(f.signature)
               << ",\"blocks\":" << f.blocks << ",\"params\":" << f.params
               << ",\"locals\":" << f.locals << "}";
        }
        js << "],\"diagnostics\":[";
        for (size_t i = 0; i < r.diagnostics.size(); ++i) {
            const auto& d = r.diagnostics[i];
            if (i) js << ",";
            js << "{\"severity\":" << int(d.severity) << ",\"code\":" << quote(d.code)
               << ",\"message\":" << quote(d.message) << ",\"address\":" << d.address << "}";
        }
        js << "]}";
        owned->json = js.str();
    } catch (const std::exception& e) {
        res->ok = 0;
        res->error_code = keep(*owned, "api.exception");
        res->error_message = keep(*owned, e.what());
    } catch (...) {
        res->ok = 0;
        res->error_code = keep(*owned, "api.exception");
        res->error_message = keep(*owned, "unknown failure inside the engine");
    }
    res->opaque = owned;
    return res;
}

void binoryx_result_free(binoryx_result* res) {
    if (!res) return;
    delete static_cast<Owned*>(res->opaque);
    delete res;
}

const char* binoryx_result_json(const binoryx_result* res) {
    if (!res || !res->opaque) return "{}";
    return static_cast<const Owned*>(res->opaque)->json.c_str();
}

const char* binoryx_capabilities_json(void) {
    static std::string cached;
    if (!cached.empty()) return cached.c_str();
    std::ostringstream js;
    js << "[";
    const auto rows = binoryx::capability_matrix();
    for (size_t i = 0; i < rows.size(); ++i) {
        if (i) js << ",";
        js << "{\"stage\":" << quote(rows[i].stage) << ",\"x86_64\":" << quote(rows[i].x86_64)
           << ",\"aarch64\":" << quote(rows[i].aarch64) << "}";
    }
    js << "]";
    cached = js.str();
    return cached.c_str();
}

const char* binoryx_version(void) { return BINORYX_VERSION; }


}  // extern "C"

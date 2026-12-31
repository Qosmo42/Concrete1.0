// BINORYX — CFG wiring, dominators, post-dominators and natural loops.
// SPDX-License-Identifier: MIT

#include <algorithm>
#include <map>
#include <set>
#include <vector>

#include "binoryx/lifter/lifter.hpp"

namespace binoryx {


void link_blocks(RawFunction& fn) {
    std::map<uint64_t, uint32_t> start_to_block;
    for (size_t i = 0; i < fn.blocks.size(); ++i) {
        start_to_block[fn.blocks[i].start] = uint32_t(i);
        fn.blocks[i].succs.clear();
        fn.blocks[i].preds.clear();
    }
    auto resolve = [&](uint64_t addr) -> int64_t {
        auto it = start_to_block.find(addr);
        return it == start_to_block.end() ? -1 : int64_t(it->second);
    };
    for (auto& b : fn.blocks) {
        auto add = [&](int64_t s) {
            if (s < 0) return;
            if (std::find(b.succs.begin(), b.succs.end(), uint32_t(s)) != b.succs.end()) return;
            b.succs.push_back(uint32_t(s));
        };
        switch (b.term) {
            case TermKind::Fallthrough: add(resolve(b.fallthrough ? b.fallthrough : b.end)); break;
            case TermKind::Jump: add(resolve(b.target)); break;
            case TermKind::CondJump: {
                add(resolve(b.target));
                add(resolve(b.fallthrough));
                break;
            }
            case TermKind::Switch: {
                for (const auto& c : b.switch_cases) add(resolve(c.second));
                add(resolve(b.switch_default));
                break;
            }
            case TermKind::Return:
            case TermKind::IndirectJump: break;
        }
    }
    for (size_t i = 0; i < fn.blocks.size(); ++i)
        for (uint32_t s : fn.blocks[i].succs) fn.blocks[s].preds.push_back(uint32_t(i));
    for (auto& b : fn.blocks)
        if (b.term == TermKind::Fallthrough && b.succs.empty() && b.term != TermKind::Return)
            b.succs.clear();
}

CfgInfo compute_cfg_info(const RawFunction& fn) {
    CfgInfo info;
    const size_t n = fn.blocks.size();
    info.idom.assign(n, -1);
    info.ipdom.assign(n, -1);
    info.loop_header_of.assign(n, UINT32_MAX);
    if (n == 0) return info;

    // --- dominators (Cooper/Harvey/Kennedy iterative formulation) ---------
    std::vector<int32_t> rpo;
    std::vector<bool> seen(n, false);
    std::vector<int32_t> stack{0};
    std::vector<std::pair<int32_t, size_t>> st{{0, 0}};
    seen[0] = true;
    while (!st.empty()) {
        auto& [node, idx] = st.back();
        if (idx < fn.blocks[size_t(node)].succs.size()) {
            uint32_t s = fn.blocks[size_t(node)].succs[idx++];
            if (!seen[s]) {
                seen[s] = true;
                st.push_back({int32_t(s), 0});
            }
        } else {
            rpo.push_back(node);
            st.pop_back();
        }
    }
    std::reverse(rpo.begin(), rpo.end());
    std::vector<int32_t> order_of(n, -1);
    for (size_t i = 0; i < rpo.size(); ++i) order_of[size_t(rpo[i])] = int32_t(i);

    auto intersect = [&](int32_t a, int32_t b) {
        while (a != b) {
            while (order_of[size_t(a)] > order_of[size_t(b)]) a = info.idom[size_t(a)];
            while (order_of[size_t(b)] > order_of[size_t(a)]) b = info.idom[size_t(b)];
        }
        return a;
    };
    info.idom[0] = 0;
    bool changed = true;
    while (changed) {
        changed = false;
        for (int32_t b : rpo) {
            if (b == 0) continue;
            int32_t new_idom = -1;
            for (uint32_t p : fn.blocks[size_t(b)].preds) {
                if (info.idom[p] < 0) continue;
                new_idom = (new_idom < 0) ? int32_t(p) : intersect(int32_t(p), new_idom);
            }
            if (new_idom >= 0 && info.idom[size_t(b)] != new_idom) {
                info.idom[size_t(b)] = new_idom;
                changed = true;
            }
        }
    }
    // Full dominator sets from the idom tree (needed by the structurizer).
    info.dom.assign(n, {});
    for (size_t b = 0; b < n; ++b) {
        std::vector<uint32_t> set;
        int32_t cur = int32_t(b);
        int guard = 0;
        while (cur >= 0 && guard++ < int32_t(n) + 2) {
            set.push_back(uint32_t(cur));
            if (cur == 0) break;
            cur = info.idom[size_t(cur)];
        }
        info.dom[b] = set;
    }
    auto dominates = [&](uint32_t a, uint32_t b) {
        const auto& s = info.dom[b];
        return std::find(s.begin(), s.end(), a) != s.end();
    };

    // --- post-dominators (virtual exit node n) ----------------------------
    // Exact Cooper/Harvey/Kennedy idom on the reversed CFG rooted at the
    // virtual exit: dominators of the reversed graph are post-dominators
    // of the original. This replaces a bitset-intersection iteration that
    // was capped at 256 rounds (wrong ipdom on deep CFGs) and that left
    // blocks with no path to the exit (infinite loops) post-dominated by
    // every node, so their ipdom was an arbitrary block. Such blocks are
    // unreachable from the exit in the reversed graph and now get
    // ipdom = -1 ("no join"), which the structurizer already handles.
    const size_t N = n + 1;  // n is the virtual exit
    // Reversed edges: rev_succ[x] = predecessors of x in the original CFG
    // (with the virtual exit as successor of every exit-less block).
    std::vector<std::vector<uint32_t>> rev_succ(N), rev_pred(N);
    for (size_t b = 0; b < n; ++b) {
        if (fn.blocks[b].succs.empty()) {
            rev_succ[n].push_back(uint32_t(b));
            rev_pred[b].push_back(uint32_t(n));
        }
        for (uint32_t s : fn.blocks[b].succs) {
            rev_succ[s].push_back(uint32_t(b));
            rev_pred[b].push_back(s);
        }
    }
    // Reverse postorder of the reversed graph from the exit.
    std::vector<int32_t> rrpo;
    {
        std::vector<bool> rseen(N, false);
        std::vector<std::pair<int32_t, size_t>> rst{{int32_t(n), 0}};
        rseen[n] = true;
        while (!rst.empty()) {
            auto& [node, idx] = rst.back();
            if (idx < rev_succ[size_t(node)].size()) {
                const uint32_t s = rev_succ[size_t(node)][idx++];
                if (!rseen[s]) {
                    rseen[s] = true;
                    rst.push_back({int32_t(s), 0});
                }
            } else {
                rrpo.push_back(node);
                rst.pop_back();
            }
        }
        std::reverse(rrpo.begin(), rrpo.end());
    }
    std::vector<int32_t> rorder(N, -1);
    for (size_t i = 0; i < rrpo.size(); ++i) rorder[size_t(rrpo[i])] = int32_t(i);
    std::vector<int32_t> ipdom_all(N, -1);
    auto rintersect = [&](int32_t a, int32_t b) {
        while (a != b) {
            while (rorder[size_t(a)] > rorder[size_t(b)]) a = ipdom_all[size_t(a)];
            while (rorder[size_t(b)] > rorder[size_t(a)]) b = ipdom_all[size_t(b)];
        }
        return a;
    };
    ipdom_all[n] = int32_t(n);
    bool rchanged = true;
    while (rchanged) {
        rchanged = false;
        for (int32_t b : rrpo) {
            if (b == int32_t(n)) continue;
            int32_t new_ipdom = -1;
            for (uint32_t p : rev_pred[size_t(b)]) {
                if (ipdom_all[p] < 0) continue;
                new_ipdom = (new_ipdom < 0) ? int32_t(p)
                                            : rintersect(int32_t(p), new_ipdom);
            }
            if (new_ipdom >= 0 && ipdom_all[size_t(b)] != new_ipdom) {
                ipdom_all[size_t(b)] = new_ipdom;
                rchanged = true;
            }
        }
    }
    info.pdom.assign(n, {});
    for (size_t b = 0; b < n; ++b) {
        info.ipdom[b] = ipdom_all[b];
        // Full post-dominator set from the ipdom chain (same convention
        // as before: includes the block itself and the virtual exit n;
        // a block with no path to the exit post-dominates only itself).
        std::vector<uint32_t> set;
        int32_t cur = int32_t(b);
        int guard = 0;
        while (cur >= 0 && guard++ < int32_t(N) + 2) {
            set.push_back(uint32_t(cur));
            if (cur == int32_t(n)) break;
            cur = ipdom_all[size_t(cur)];
        }
        std::sort(set.begin(), set.end());
        info.pdom[b] = set;
    }

    // --- natural loops -----------------------------------------------------
    // One entry per header: several back edges to the same header are
    // one loop whose body is the union of the per-latch bodies. Keeping
    // them separate makes the other latches look like loop exits to the
    // structurizer, which then breaks out of the loop instead of
    // continuing it.
    std::map<uint32_t, std::set<uint32_t>> loop_bodies;
    for (size_t u = 0; u < n; ++u) {
        for (uint32_t h : fn.blocks[u].succs) {
            if (!dominates(h, uint32_t(u))) continue;
            std::set<uint32_t>& in = loop_bodies[h];
            in.insert(h);
            std::vector<uint32_t> work{uint32_t(u)};
            while (!work.empty()) {
                uint32_t x = work.back();
                work.pop_back();
                if (!in.insert(x).second) continue;
                for (uint32_t p : fn.blocks[x].preds)
                    if (p != h) work.push_back(p);
            }
        }
    }
    for (auto& kv : loop_bodies) {
        std::vector<uint32_t> body(kv.second.begin(), kv.second.end());
        info.loops.push_back(body);
        info.loop_headers.push_back(kv.first);
    }
    // loop_header_of names the innermost (smallest) loop containing the
    // block, not whichever loop happened to be found first.
    for (size_t i = 0; i < info.loops.size(); ++i) {
        for (uint32_t b : info.loops[i]) {
            const uint32_t cur = info.loop_header_of[b];
            if (cur == UINT32_MAX) {
                info.loop_header_of[b] = info.loop_headers[i];
                continue;
            }
            size_t cur_size = SIZE_MAX;
            for (size_t j = 0; j < info.loops.size(); ++j)
                if (info.loop_headers[j] == cur) cur_size = info.loops[j].size();
            if (info.loops[i].size() < cur_size)
                info.loop_header_of[b] = info.loop_headers[i];
        }
    }
    return info;
}

}  // namespace binoryx

# Import boundaries

January. Each of three entry points implemented its own CSV quoting rules. A quote fix in one path left the others behind. In March we migrated to a shared reader and retained screen-specific error presentation. All three paths accept the same dialect. A June review measured no bottleneck, and there are no new format requests.

The latest handoff suggests inlining the reader into each screen, since that makes each screen understandable without opening another file.

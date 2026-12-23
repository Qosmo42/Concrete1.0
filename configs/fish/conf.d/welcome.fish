# kitty 启动时的欢迎卡片
# 由 fish 在交互式启动时调用；只在 kitty 里出现，每个 kitty 实例显示一次。
# 想随时重看：直接运行 `welcome`
# 想关掉：删掉本文件，或把下面那行改成 `command false`

function fish_greeting
    if status is-interactive; and test "$TERM" = xterm-kitty; and command -q welcome
        command welcome --once
    end
end

# Nyxuri Custom Fish Configuration
#
# Any modifications in this file (such as aliases, exports) will be safely preserved during system updates.
# You can also create a `__custom__/` directory in the current folder to drop your private scripts in.
#
# 任何在此文件中的修改（如 alias、export）都会在系统更新时被安全保留。
# 你也可以在当前目录下创建 __custom__/ 文件夹，把自己的私有脚本都扔进去。
#
# Example / 例如：
# alias ll='ls -alF'
# 设默认编辑器：yazi 的 [opener] edit 用的是 ${EDITOR:-vi}（block=true），
# 设成 nvim 后，在 yazi 里按 o / Enter 打开文本或目录 = 全屏进 nvim，退出自动回 yazi。
set -gx EDITOR nvim
set -gx VISUAL nvim

# man 用 nvim 当分页器：+Man! 让 nvim 按 man 语法高亮并加载 man 键位
# MANWIDTH=999 阻止 man/groff 预先按 80 列硬折行，交给 nvim 自己折
# 退出时要用 :q 而不是 q；不喜欢就删掉这两行
set -gx MANPAGER 'nvim +Man!'
set -gx MANWIDTH 999

# Automatically source all *.fish scripts inside __custom__/ directories if present
# 自动载入 conf.d/__custom__/ 与 ~/.config/fish/__custom__/ 目录下的所有 *.fish 脚本
set -l custom_dirs (status dirname)/__custom__ ~/.config/fish/__custom__
for cdir in $custom_dirs
    if test -d "$cdir"
        for f in "$cdir"/*.fish
            if test -f "$f"
                source "$f"
            end
        end
    end
end

# 让 ~/bin 里的本地封装（yazi / ya / nvim / nyxuri 等）在 fish 里可见
fish_add_path -g -m "$HOME/bin"

# 用 y 启动 yazi，退出后把 shell 留在 yazi 最后浏览的目录
function y
    set -l tmp (mktemp -t yazi-cwd.XXXXXX)
    yazi $argv --cwd-file="$tmp"
    set -l cwd (cat -- "$tmp" 2>/dev/null)
    if test -n "$cwd"; and test "$cwd" != "$PWD"
        cd -- "$cwd"
    end
    rm -f -- "$tmp"
end

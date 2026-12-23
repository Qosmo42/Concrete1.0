function keymaps --description '跳转到快捷键文档（customized/inherent 两套；默认看本机现况；-e 用编辑器打开）'
    set -l root $HOME/.dsh/skills/keybindings

    # 解析 -e/--edit 与位置参数
    set -l edit 0
    set -l section
    set -l tool
    for a in $argv
        switch $a
            case -e --edit
                set edit 1
            case customized c C
                set section customized
            case inherent i I
                set section inherent
            case '*'
                if test -n "$tool"
                    echo "keymaps: 参数太多（只接一个工具名）: $a" >&2
                    return 1
                end
                set tool $a
        end
    end

    if not test -d "$root"
        echo "keymaps: 文档目录不存在: $root" >&2
        return 1
    end

    # 只给目录：cd 进去就完事
    if test -z "$tool"
        if test -n "$section"
            cd "$root/$section"; or return 1
        else
            cd "$root"; or return 1
        end
        return 0
    end

    # 只给工具名 → 默认看「本机现况」（customized）
    test -n "$section"; or set section customized
    set -l file $root/$section/(string replace -r '\.md$' '' -- $tool).md

    if not test -f "$file"
        echo "keymaps: 没有这个文档: $section/$tool" >&2
        echo "可用工具:" >&2
        printf '  %s\n' (for f in $root/customized/*.md; string replace -r '\.md$' '' -- (path basename -- $f); end) >&2
        echo "可用前缀: customized(=c)  inherent(=i)" >&2
        return 1
    end

    if test $edit -eq 1
        cd (path dirname -- $file); or return 1
        set -l ed $EDITOR
        test -n "$ed"; or set ed nvim
        exec $ed $file
    end

    cd (path dirname -- $file); or return 1
    echo $file
end

complete -c keymaps -f -n 'test (count (commandline -opc)) -eq 1' -a 'customized inherent kitty niri shell tui'
complete -c keymaps -f -n 'test (count (commandline -opc)) -gt 1'

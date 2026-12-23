function proj --description '跳转到 ~/Projects/program-files（可接子目录，Tab 补全）'
    set -l root $HOME/Projects/program-files
    set -l target $root
    if set -q argv[1]
        if string match -q '/*' -- $argv[1]
            set target $argv[1]          # 传绝对路径就按原样走
        else
            set target $root/$argv[1]
        end
    end
    if not test -d "$target"
        echo "proj: 目录不存在: $target" >&2
        echo "可用的子目录:" >&2
        for d in $root/*/
            echo "  "(path basename -- $d) >&2
        end
        return 1
    end
    cd "$target"; or return 1
end

complete -c proj -f -a '(for d in $HOME/Projects/program-files/*/; path basename -- $d; end)'

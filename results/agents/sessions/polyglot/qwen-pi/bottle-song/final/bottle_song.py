def recite(start, take=1):
    def number_word(n, capitalize=False):
        if n == 0:
            word = "no"
        else:
            words = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"]
            word = words[n]
        return word.capitalize() if capitalize else word
    
    def bottle_word(n):
        if n == 1:
            return "bottle"
        return "bottles"
    
    result = []
    
    for i in range(take):
        current = start - i
        next_count = current - 1
        
        if i > 0:
            result.append("")
        
        num_word = number_word(current, capitalize=True)
        bottle = bottle_word(current)
        
        result.append(f"{num_word} green {bottle} hanging on the wall,")
        result.append(f"{num_word} green {bottle} hanging on the wall,")
        result.append("And if one green bottle should accidentally fall,")
        
        next_num = number_word(next_count, capitalize=False)
        next_bottle = bottle_word(next_count)
        result.append(f"There'll be {next_num} green {next_bottle} hanging on the wall.")
    
    return result

def recite(start, take=1):
    """
    Recite the verses of the "99 Bottles of Beer" song.

    Args:
        start: The starting number of bottles (0-99)
        take: The number of verses to recite (default is 1)

    Returns:
        A list of strings representing the lyrics
    """
    result = []

    for i in range(take):
        current = start - i

        # Add blank line between verses (except before the first verse)
        if i > 0:
            result.append("")

        # Generate the verse based on the current number of bottles
        if current == 0:
            # Verse with 0 bottles
            result.append("No more bottles of beer on the wall, no more bottles of beer.")
            result.append("Go to the store and buy some more, 99 bottles of beer on the wall.")
        elif current == 1:
            # Verse with 1 bottle
            result.append("1 bottle of beer on the wall, 1 bottle of beer.")
            result.append("Take it down and pass it around, no more bottles of beer on the wall.")
        elif current == 2:
            # Verse with 2 bottles
            result.append("2 bottles of beer on the wall, 2 bottles of beer.")
            result.append("Take one down and pass it around, 1 bottle of beer on the wall.")
        else:
            # Generic verse for 3 or more bottles
            result.append(f"{current} bottles of beer on the wall, {current} bottles of beer.")
            result.append(f"Take one down and pass it around, {current - 1} bottles of beer on the wall.")

    return result
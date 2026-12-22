def encode(numbers):
    """
    Encode a list of integers into VLQ (Variable Length Quantity) format.
    
    Each integer is encoded as a series of 7-bit bytes where:
    - The most significant bit (bit 7) indicates if more bytes follow
    - The remaining 7 bits contain the data
    - Numbers are encoded in big-endian order (most significant bits first)
    
    Args:
        numbers: List of non-negative integers to encode
        
    Returns:
        List of bytes representing the VLQ encoding
        
    Raises:
        ValueError: If a number is negative or exceeds 32-bit unsigned integer range
    """
    result = []
    
    for number in numbers:
        if number < 0:
            raise ValueError("Number cannot be negative")
        if number > 0xFFFFFFFF:
            raise ValueError("Number exceeds 32-bit unsigned integer range")
        
        # Handle zero as a special case
        if number == 0:
            result.append(0)
            continue
            
        # Build the VLQ encoding for this number
        temp = []
        
        # Extract 7 bits at a time from the number, starting from the most significant
        # First, determine how many 7-bit chunks we need
        chunks = []
        temp_num = number
        while temp_num > 0:
            chunks.append(temp_num & 0x7F)
            temp_num >>= 7
        
        # If number is 0, we need one chunk
        if not chunks:
            chunks = [0]
        
        # Reverse chunks to get most significant first
        chunks.reverse()
        
        # Now build the bytes with continuation bits
        # All chunks except the last one get the continuation bit set
        for i, chunk in enumerate(chunks):
            if i < len(chunks) - 1:
                # More chunks follow, set continuation bit
                temp.append(chunk | 0x80)
            else:
                # Last chunk, no continuation bit
                temp.append(chunk)
        
        result.extend(temp)
    
    return result


def decode(bytes_):
    """
    Decode a list of bytes from VLQ format into integers.
    
    Processes the byte stream, combining bytes into integers until
    a byte with the most significant bit clear (0) is encountered.
    
    Args:
        bytes_: List of bytes in VLQ format
        
    Returns:
        List of decoded integers
        
    Raises:
        ValueError: If the sequence is incomplete (ends with continuation bit set)
    """
    result = []
    current_value = 0
    has_value = False
    
    for byte in bytes_:
        # Extract the 7 data bits (clear the continuation bit)
        data_bits = byte & 0x7F
        
        # Shift existing value left by 7 and add the new data bits
        if has_value:
            current_value = (current_value << 7) | data_bits
        else:
            current_value = data_bits
            has_value = True
        
        # Check if this is the last byte (continuation bit is clear)
        if byte & 0x80 == 0:
            # Complete value found
            result.append(current_value)
            current_value = 0
            has_value = False
    
    # If we're still waiting for a terminating byte, the sequence is incomplete
    if has_value:
        raise ValueError("incomplete sequence")
    
    return result

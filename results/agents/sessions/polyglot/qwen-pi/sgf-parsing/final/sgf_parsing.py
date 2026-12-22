class SgfTree:
    def __init__(self, properties=None, children=None):
        self.properties = properties or {}
        self.children = children or []

    def __eq__(self, other):
        if not isinstance(other, SgfTree):
            return False
        for key, value in self.properties.items():
            if key not in other.properties:
                return False
            if other.properties[key] != value:
                return False
        for key in other.properties.keys():
            if key not in self.properties:
                return False
        if len(self.children) != len(other.children):
            return False
        for child, other_child in zip(self.children, other.children):
            if child != other_child:
                return False
        return True

    def __ne__(self, other):
        return not self == other


def parse(input_string):
    if not input_string:
        raise ValueError("tree missing")
    
    if not input_string.startswith("(") or not input_string.endswith(")"):
        raise ValueError("tree missing")
    
    # Remove outer parentheses
    content = input_string[1:-1]
    
    if not content:
        raise ValueError("tree with no nodes")
    
    # Parse the tree structure
    root = _parse_tree(content)
    return root


def _parse_tree(content):
    """Parse tree content and return SgfTree."""
    pos = 0
    
    # Parse the first node
    node, pos = _parse_node(content, pos)
    
    # Parse any children (separated by semicolons or in parentheses)
    children = []
    while pos < len(content):
        if content[pos] == ';':
            # This is a new node in the sequence
            pos += 1  # Skip semicolon
            child_node, pos = _parse_node(content, pos)
            children.append(SgfTree(properties=child_node))
        elif content[pos] == '(':
            # This is a variation tree
            # Find the matching closing parenthesis
            depth = 1
            start = pos + 1
            pos += 1
            while pos < len(content) and depth > 0:
                if content[pos] == '(':
                    depth += 1
                elif content[pos] == ')':
                    depth -= 1
                pos += 1
            
            # Parse the child tree
            child_content = content[start:pos-1]
            if child_content:
                child = _parse_tree(child_content)
                children.append(child)
        else:
            pos += 1
    
    return SgfTree(properties=node, children=children)


def _parse_node(content, pos):
    """Parse a node starting at pos. Returns (properties_dict, new_pos)."""
    properties = {}
    
    # Skip semicolon if present
    if pos < len(content) and content[pos] == ';':
        pos += 1
    
    # Parse properties
    while pos < len(content):
        # Stop if we hit a child tree or semicolon (new node)
        if content[pos] == '(' or content[pos] == ';':
            break
        
        # Parse property key
        key_start = pos
        while pos < len(content) and content[pos] not in '[;(':
            pos += 1
        
        if pos >= len(content) or content[pos] != '[':
            # No delimiter found
            if pos > key_start:
                raise ValueError("properties without delimiter")
            break
            
        key = content[key_start:pos]
        
        # Validate key is uppercase
        if not key.isupper():
            raise ValueError("property must be in uppercase")
        
        # Parse property values
        values = []
        
        # Parse all values for this property (each starts with '[')
        while pos < len(content) and content[pos] == '[':
            pos += 1  # Skip opening bracket
            value_start = pos
            
            # Find the closing bracket, handling escapes
            while pos < len(content):
                if content[pos] == '\\':
                    pos += 2  # Skip escaped character
                elif content[pos] == ']':
                    break
                else:
                    pos += 1
            
            if pos >= len(content):
                raise ValueError("properties without delimiter")
            
            # Extract raw value
            raw_value = content[value_start:pos]
            
            # Process escape sequences
            value = _process_value(raw_value)
            values.append(value)
            
            pos += 1  # Skip closing bracket
        
        properties[key] = values
    
    return properties, pos


def _process_value(raw_value):
    """Process escape sequences in a property value."""
    result = []
    i = 0
    
    while i < len(raw_value):
        if raw_value[i] == '\\':
            # Escape sequence
            if i + 1 < len(raw_value):
                next_char = raw_value[i + 1]
                if next_char == '\n':
                    # Escaped newline - remove it
                    i += 2
                elif next_char in ['\t', ' ']:
                    # Escaped whitespace - convert to space
                    result.append(' ')
                    i += 2
                else:
                    # Any other character after backslash - insert as-is
                    result.append(next_char)
                    i += 2
            else:
                # Trailing backslash - keep it
                result.append('\\')
                i += 1
        elif raw_value[i] == '\n':
            # Unescaped newline - keep as newline
            result.append('\n')
            i += 1
        elif raw_value[i] in ['\t', ' ']:
            # Whitespace - convert to space
            result.append(' ')
            i += 1
        else:
            # Regular character
            result.append(raw_value[i])
            i += 1
    
    return ''.join(result)

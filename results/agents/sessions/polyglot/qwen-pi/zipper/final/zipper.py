class Zipper:
    """
    A zipper for a binary tree, represented as nested dictionaries.
    
    Each node is a dictionary with keys: 'value', 'left', 'right'
    The zipper maintains a focus on a specific node and can navigate
    up, down, left, and right while tracking the path for reconstruction.
    """
    
    def __init__(self, focus, path=None):
        """
        Initialize a zipper with a focus node and path.
        
        Args:
            focus: The current focused node (dict or None)
            path: List of breadcrumbs for navigation (list of tuples)
        """
        self._focus = focus
        self._path = path if path is not None else []
    
    @staticmethod
    def from_tree(tree):
        """
        Create a zipper from a tree, with focus on the root.
        
        Args:
            tree: The root node of the tree (dict)
            
        Returns:
            A Zipper focused on the root node
        """
        return Zipper(tree, [])
    
    def value(self):
        """
        Get the value of the focus node.
        
        Returns:
            The value of the focused node, or None if no focus
        """
        if self._focus is None:
            return None
        return self._focus.get('value')
    
    def set_value(self, new_value):
        """
        Set the value of the focus node.
        
        Args:
            new_value: The new value to set
            
        Returns:
            A new Zipper with the updated focus
        """
        if self._focus is None:
            return self
        
        new_focus = {
            'value': new_value,
            'left': self._focus.get('left'),
            'right': self._focus.get('right')
        }
        
        return Zipper(new_focus, self._path.copy())
    
    def left(self):
        """
        Move focus to the left child.
        
        Returns:
            A new Zipper focused on the left child, or None if no left child
        """
        if self._focus is None:
            return None
        
        left_child = self._focus.get('left')
        if left_child is None:
            return None
        
        # Add current focus to path as breadcrumb
        # Store: direction, sibling, parent_value
        new_path = self._path.copy()
        new_path.append(('left', self._focus.get('right'), self._focus.get('value')))
        
        return Zipper(left_child, new_path)
    
    def set_left(self, new_subtree):
        """
        Set the left subtree of the focus node.
        
        Args:
            new_subtree: The new left subtree (dict or None)
            
        Returns:
            A new Zipper with the updated focus
        """
        if self._focus is None:
            return self
        
        new_focus = {
            'value': self._focus.get('value'),
            'left': new_subtree,
            'right': self._focus.get('right')
        }
        
        return Zipper(new_focus, self._path.copy())
    
    def right(self):
        """
        Move focus to the right child.
        
        Returns:
            A new Zipper focused on the right child, or None if no right child
        """
        if self._focus is None:
            return None
        
        right_child = self._focus.get('right')
        if right_child is None:
            return None
        
        # Add current focus to path as breadcrumb
        # Store: direction, sibling, parent_value
        new_path = self._path.copy()
        new_path.append(('right', self._focus.get('left'), self._focus.get('value')))
        
        return Zipper(right_child, new_path)
    
    def set_right(self, new_subtree):
        """
        Set the right subtree of the focus node.
        
        Args:
            new_subtree: The new right subtree (dict or None)
            
        Returns:
            A new Zipper with the updated focus
        """
        if self._focus is None:
            return self
        
        new_focus = {
            'value': self._focus.get('value'),
            'left': self._focus.get('left'),
            'right': new_subtree
        }
        
        return Zipper(new_focus, self._path.copy())
    
    def up(self):
        """
        Move focus to the parent node.
        
        Returns:
            A new Zipper focused on the parent, or None if at root
        """
        if not self._path:
            return None
        
        # Get the last breadcrumb
        direction, sibling, parent_value = self._path[-1]
        new_path = self._path[:-1].copy()
        
        # Reconstruct the parent node
        if direction == 'left':
            # We came from left, so current focus is the left child
            parent_focus = {
                'value': parent_value,
                'left': self._focus,
                'right': sibling
            }
        else:
            # We came from right, so current focus is the right child
            parent_focus = {
                'value': parent_value,
                'left': sibling,
                'right': self._focus
            }
        
        return Zipper(parent_focus, new_path)
    
    def to_tree(self):
        """
        Convert the zipper back to a tree.
        
        Returns:
            The tree with the zipper's focus as the root
        """
        if self._focus is None:
            return None
        
        # Reconstruct the tree by going up to the root
        current_focus = self._focus
        current_path = self._path.copy()
        
        while current_path:
            direction, sibling, parent_value = current_path.pop()
            if direction == 'left':
                # Current focus is the left child
                current_focus = {
                    'value': parent_value,
                    'left': current_focus,
                    'right': sibling
                }
            else:
                # Current focus is the right child
                current_focus = {
                    'value': parent_value,
                    'left': sibling,
                    'right': current_focus
                }
        
        return current_focus
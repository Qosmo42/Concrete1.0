import "./ContactItem.css";

export const ContactItem = ({ contact, onDelete, onSelectContact }) => {
  const { id, firstName, lastName } = contact;

  const handleDelete = (event) => {
    event.stopPropagation();
    onDelete(id);
  };

  const handleDoubleClick = () => {
    onSelectContact(id);
  };

  return (
    <div className="contact-item" onDoubleClick={handleDoubleClick}>
      <p className="full-name">
        {firstName} {lastName}
      </p>
      <button
        type="button"
        className="delete-btn"
        onClick={handleDelete}
        aria-label="Delete contact"
      >
        ×
      </button>
    </div>
  );
};

export default ContactItem;

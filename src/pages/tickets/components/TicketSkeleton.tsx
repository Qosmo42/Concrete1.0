import "./TicketSkeleton.scss";

export default function TicketSkeleton() {
    return (
        <div className="ticket-skeleton">
            <div className="skeleton sk-top"></div>
            <div className="skeleton sk-route"></div>
            <div className="skeleton sk-info"></div>
            <div className="skeleton sk-footer"></div>
        </div>
    );
}
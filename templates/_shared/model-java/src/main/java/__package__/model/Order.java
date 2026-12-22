package {{package}}.model;

import java.util.ArrayList;
import java.util.List;

/** An order that rules or decisions put a discount on. The rules explain themselves in {@code reasons}. */
public class Order {

    private String id;
    private Customer customer;
    private double amount;
    private double discountPercent;
    private List<String> reasons = new ArrayList<>();

    public Order() {
    }

    public Order(String id, Customer customer, double amount) {
        this.id = id;
        this.customer = customer;
        this.amount = amount;
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public Customer getCustomer() {
        return customer;
    }

    public void setCustomer(Customer customer) {
        this.customer = customer;
    }

    public double getAmount() {
        return amount;
    }

    public void setAmount(double amount) {
        this.amount = amount;
    }

    public double getDiscountPercent() {
        return discountPercent;
    }

    public void setDiscountPercent(double discountPercent) {
        this.discountPercent = discountPercent;
    }

    public List<String> getReasons() {
        return reasons;
    }

    public void setReasons(List<String> reasons) {
        this.reasons = reasons;
    }

    /** Records why a rule acted; convenient to call from a rule consequence. */
    public void addReason(String reason) {
        reasons.add(reason);
    }

    @Override
    public String toString() {
        return "Order[" + id + ", " + customer + ", amount=" + amount + ", discount=" + discountPercent + "%]";
    }
}

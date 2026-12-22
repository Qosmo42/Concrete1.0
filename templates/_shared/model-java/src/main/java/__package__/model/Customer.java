package {{package}}.model;

/**
 * A customer. Facts are plain JavaBeans: a public no-argument constructor, getters and setters, so that the rule
 * engine, the DMN engine and JSON (Jackson) can all read and write them.
 */
public class Customer {

    private String name;
    private CustomerTier tier = CustomerTier.STANDARD;
    private int yearsActive;

    public Customer() {
    }

    public Customer(String name, CustomerTier tier, int yearsActive) {
        this.name = name;
        this.tier = tier;
        this.yearsActive = yearsActive;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public CustomerTier getTier() {
        return tier;
    }

    public void setTier(CustomerTier tier) {
        this.tier = tier;
    }

    public int getYearsActive() {
        return yearsActive;
    }

    public void setYearsActive(int yearsActive) {
        this.yearsActive = yearsActive;
    }

    @Override
    public String toString() {
        return "Customer[" + name + ", " + tier + ", " + yearsActive + " years]";
    }
}

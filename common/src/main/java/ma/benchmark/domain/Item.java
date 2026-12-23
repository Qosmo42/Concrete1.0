package ma.benchmark.domain;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;
@Entity @Table(name="item",indexes={
 @Index(name="idx_item_category",columnList="category_id"),
 @Index(name="idx_item_updated_at",columnList="updated_at")})
@JsonIgnoreProperties({"hibernateLazyInitializer","handler"})
public class Item {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @Column(nullable=false,unique=true,length=64) private String sku;
    @Column(nullable=false,length=128) private String name;
    @Column(nullable=false,precision=10,scale=2) private BigDecimal price;
    @Column(nullable=false) private int stock;
    @Column(nullable=false,length=6000) private String description="";
    @ManyToOne(fetch=FetchType.LAZY,optional=false) @JoinColumn(name="category_id",nullable=false) private Category category;
    @Column(name="updated_at",nullable=false) private LocalDateTime updatedAt;
    @PrePersist @PreUpdate void touch(){updatedAt=LocalDateTime.now(java.time.Clock.systemUTC());}
    public Long getId(){return id;}
    public String getSku(){return sku;} public void setSku(String v){sku=v;}
    public String getName(){return name;} public void setName(String v){name=v;}
    public BigDecimal getPrice(){return price;} public void setPrice(BigDecimal v){price=v;}
    public int getStock(){return stock;} public void setStock(int v){stock=v;}
    public String getDescription(){return description;} public void setDescription(String v){description=v;}
    public Category getCategory(){return category;} public void setCategory(Category v){category=v;}
    public LocalDateTime getUpdatedAt(){return updatedAt;}
}

package ma.benchmark.domain;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.persistence.*;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
@Entity @Table(name="category")
@JsonIgnoreProperties({"hibernateLazyInitializer","handler"})
public class Category {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @Column(nullable=false,unique=true,length=32) private String code;
    @Column(nullable=false,length=128) private String name;
    @Column(nullable=false,length=6000) private String description="";
    @Column(name="updated_at",nullable=false) private LocalDateTime updatedAt;
    @OneToMany(mappedBy="category") private List<Item> items=new ArrayList<>();
    @PrePersist @PreUpdate void touch(){updatedAt=LocalDateTime.now(java.time.Clock.systemUTC());}
    public Long getId(){return id;}
    public String getCode(){return code;} public void setCode(String v){code=v;}
    public String getName(){return name;} public void setName(String v){name=v;}
    public String getDescription(){return description;} public void setDescription(String v){description=v;}
    public LocalDateTime getUpdatedAt(){return updatedAt;}
    public List<Item> getItems(){return items;}
}

package ma.benchmark.service;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import org.springframework.data.domain.Page;
public final class ApiTypes {
 private ApiTypes(){}
 public record CategoryInput(String code,String name,String description){}
 public record ItemInput(String sku,String name,BigDecimal price,Integer stock,String category,String description){}
 public record CategoryView(Long id,String code,String name,String description,LocalDateTime updatedAt){}
 public record ItemView(Long id,String sku,String name,BigDecimal price,int stock,String description,Long categoryId,LocalDateTime updatedAt){}
 public record PageView<T>(List<T> content,int number,int size,long totalElements,int totalPages){
   public static <T> PageView<T> from(Page<T> p){return new PageView<>(p.getContent(),p.getNumber(),p.getSize(),p.getTotalElements(),p.getTotalPages());}
 }
}

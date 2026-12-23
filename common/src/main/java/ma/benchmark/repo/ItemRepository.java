package ma.benchmark.repo;
import ma.benchmark.domain.Item;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.repository.query.Param;
import org.springframework.data.rest.core.annotation.*;
@RepositoryRestResource(path="items",collectionResourceRel="items",itemResourceRel="item")
public interface ItemRepository extends JpaRepository<Item,Long>{
 @RestResource(path="byCategoryId",rel="byCategoryId")
 Page<Item> findByCategoryId(@Param("categoryId") Long categoryId,Pageable pageable);
 boolean existsBySku(String sku);
 @RestResource(exported=false) boolean existsByCategoryId(Long categoryId);
}

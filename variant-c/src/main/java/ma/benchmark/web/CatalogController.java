package ma.benchmark.web;
import ma.benchmark.service.*;
import static ma.benchmark.service.ApiTypes.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.ResponseEntity;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;
import java.net.URI;
import java.util.Map;
import org.springframework.dao.DataIntegrityViolationException;

@RestController
public class CatalogController {
 private final CatalogService service;
 public CatalogController(CatalogService service){this.service=service;}
 private URI location(Long id){return ServletUriComponentsBuilder.fromCurrentRequest().path("/{id}").buildAndExpand(id).toUri();}
 @GetMapping("/categories") public PageView<CategoryView> cats(@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="50") int size,@RequestParam(defaultValue="id,asc") String sort){return service.categories(CatalogService.page(page,size,sort));}
 @GetMapping("/categories/{id}") public CategoryView cat(@PathVariable long id){return service.category(id);}
 @PostMapping("/categories") public ResponseEntity<CategoryView> createCat(@RequestBody CategoryInput in){var c=service.create(in);return ResponseEntity.created(location(c.id())).body(c);}
 @PutMapping("/categories/{id}") public CategoryView putCat(@PathVariable long id,@RequestBody CategoryInput in){return service.update(id,in);}
 @DeleteMapping("/categories/{id}") public ResponseEntity<Void> deleteCat(@PathVariable long id){service.deleteCategory(id);return ResponseEntity.noContent().build();}
 @GetMapping("/items") public PageView<ItemView> items(@RequestParam(required=false) Long categoryId,@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="50") int size,@RequestParam(defaultValue="id,asc") String sort){return service.items(categoryId,CatalogService.page(page,size,sort));}
 @GetMapping("/items/{id}") public ItemView item(@PathVariable long id){return service.getItem(id);}
 @PostMapping("/items") public ResponseEntity<ItemView> createItem(@RequestBody ItemInput in){var i=service.create(in);return ResponseEntity.created(location(i.id())).body(i);}
 @PutMapping("/items/{id}") public ItemView putItem(@PathVariable long id,@RequestBody ItemInput in){return service.update(id,in);}
 @DeleteMapping("/items/{id}") public ResponseEntity<Void> deleteItem(@PathVariable long id){service.deleteItem(id);return ResponseEntity.noContent().build();}
 @GetMapping("/categories/{id}/items") public PageView<ItemView> relation(@PathVariable long id,@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="50") int size,@RequestParam(defaultValue="id,asc") String sort){return service.categoryItems(id,CatalogService.page(page,size,sort));}
 @ExceptionHandler(Failure.class) public ResponseEntity<Map<String,String>> failure(Failure e){return ResponseEntity.status(e.status).body(Map.of("error",e.getMessage()));}
 @ExceptionHandler(DataIntegrityViolationException.class) public ResponseEntity<Map<String,String>> constraint(){return ResponseEntity.status(409).body(Map.of("error","Contrainte de base de données"));}
}

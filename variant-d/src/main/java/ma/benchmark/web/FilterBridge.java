package ma.benchmark.web;
import ma.benchmark.domain.Item;
import ma.benchmark.repo.*;
import org.springframework.data.domain.*;
import org.springframework.data.web.*;
import org.springframework.data.rest.webmvc.*;
import org.springframework.hateoas.PagedModel;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
/** Spring Data REST conserve le CRUD et ses associations natifs. Ces routes rendent
 * le filtre et la pagination relationnelle strictement accessibles aux mêmes URL. */
@RepositoryRestController
public class FilterBridge {
 private final ItemRepository items;private final CategoryRepository categories;
 public FilterBridge(ItemRepository items,CategoryRepository categories){this.items=items;this.categories=categories;}
 @GetMapping(value="/items",params="categoryId")
 @ResponseBody public PagedModel<PersistentEntityResource> filter(@RequestParam Long categoryId,
   @PageableDefault(size=50,sort="id") Pageable p,PagedResourcesAssembler<Item> pages,PersistentEntityResourceAssembler assembler){
   return pages.toModel(items.findByCategoryId(categoryId,p),assembler::toModel);
 }
 @GetMapping(value="/categories/{id}/items",params="page")
 @ResponseBody public PagedModel<PersistentEntityResource> relation(@PathVariable Long id,
   @PageableDefault(size=50,sort="id") Pageable p,PagedResourcesAssembler<Item> pages,PersistentEntityResourceAssembler assembler){
   if(!categories.existsById(id))throw new ResponseStatusException(HttpStatus.NOT_FOUND);
   return pages.toModel(items.findByCategoryId(id,p),assembler::toModel);
 }
 @GetMapping(value="/categories/{id}/items",params={"size","!page"})
 @ResponseBody public PagedModel<PersistentEntityResource> relationSize(@PathVariable Long id,
   @PageableDefault(size=50,sort="id") Pageable p,PagedResourcesAssembler<Item> pages,PersistentEntityResourceAssembler assembler){
   return relation(id,p,pages,assembler);
 }
}

package ma.benchmark.web;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.*;
import ma.benchmark.service.CatalogService;
import static ma.benchmark.service.ApiTypes.*;
import org.springframework.stereotype.Component;

@Component @Path("/") @Produces(MediaType.APPLICATION_JSON) @Consumes(MediaType.APPLICATION_JSON)
public class CatalogResource {
 private final CatalogService service;
 public CatalogResource(CatalogService service){this.service=service;}
 @GET @Path("categories") public PageView<CategoryView> cats(@QueryParam("page") @DefaultValue("0") int p,@QueryParam("size") @DefaultValue("50") int s,@QueryParam("sort") @DefaultValue("id,asc") String sort){return service.categories(CatalogService.page(p,s,sort));}
 @GET @Path("categories/{id}") public CategoryView cat(@PathParam("id") long id){return service.category(id);}
 @POST @Path("categories") public Response createCat(CategoryInput in,@Context UriInfo uri){var c=service.create(in);return Response.created(uri.getAbsolutePathBuilder().path(c.id().toString()).build()).entity(c).build();}
 @PUT @Path("categories/{id}") public CategoryView putCat(@PathParam("id") long id,CategoryInput in){return service.update(id,in);}
 @DELETE @Path("categories/{id}") public Response deleteCat(@PathParam("id") long id){service.deleteCategory(id);return Response.noContent().build();}
 @GET @Path("items") public PageView<ItemView> items(@QueryParam("categoryId") Long categoryId,@QueryParam("page") @DefaultValue("0") int p,@QueryParam("size") @DefaultValue("50") int s,@QueryParam("sort") @DefaultValue("id,asc") String sort){return service.items(categoryId,CatalogService.page(p,s,sort));}
 @GET @Path("items/{id}") public ItemView item(@PathParam("id") long id){return service.getItem(id);}
 @POST @Path("items") public Response createItem(ItemInput in,@Context UriInfo uri){var i=service.create(in);return Response.created(uri.getAbsolutePathBuilder().path(i.id().toString()).build()).entity(i).build();}
 @PUT @Path("items/{id}") public ItemView putItem(@PathParam("id") long id,ItemInput in){return service.update(id,in);}
 @DELETE @Path("items/{id}") public Response deleteItem(@PathParam("id") long id){service.deleteItem(id);return Response.noContent().build();}
 @GET @Path("categories/{id}/items") public PageView<ItemView> relation(@PathParam("id") long id,@QueryParam("page") @DefaultValue("0") int p,@QueryParam("size") @DefaultValue("50") int s,@QueryParam("sort") @DefaultValue("id,asc") String sort){return service.categoryItems(id,CatalogService.page(p,s,sort));}
}

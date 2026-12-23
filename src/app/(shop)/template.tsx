export default function ShopTemplate({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="page-enter">
      {children}
    </div>
  );
}
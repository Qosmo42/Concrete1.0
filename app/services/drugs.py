class DrugService:
    def __init__(self, adapter):
        self.adapter = adapter

    async def search(self, name, limit, offset):
        return await self.adapter.search(name.strip(), limit, offset)

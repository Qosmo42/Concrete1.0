def browse(service, page=1):
    return [item["barcode"] for item in service.page(page)]


def export(scanner):
    return [item["barcode"] for item in scanner.snapshot()]

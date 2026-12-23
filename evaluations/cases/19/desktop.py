import formatters


def render(profile, code):
    return getattr(formatters, profile["formatter"])(code)

import { extendTheme } from "@chakra-ui/react";

const customTheme = extendTheme({
  colors: {
    brand: {
      50: "#e0f7fa",
      100: "#b2ebf2",
      500: "#00bcd4",
    },
  },
  fonts: {
    heading: `'Poppins', sans-serif`,
    body: `'Open Sans', sans-serif`,
  },
  components: {
    Button: {
      baseStyle: {
        borderRadius: "xl",
      },
      variants: {
        solid: {
          bg: "brand.500",
          _hover: {
            bg: "brand.600",
          },
        },
      },
    },
  },
});
export default customTheme;

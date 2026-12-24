import { detectSwagger } from "./detect"
import { parseSwaggerSpec } from "./parse"
import { mapCollection } from "../openapi/map"

export const swaggerImporter = {
  type: "swagger" as const,
  detect: detectSwagger,
  import(content: string, documentUrl?: string) {
    return mapCollection(parseSwaggerSpec(content, documentUrl))
  },
}

export { parseSwaggerSpec } from "./parse"

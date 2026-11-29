interface Route {
  name: string;
  pathPrefix: string;
  priority: number;
  localPort: number;
}

/** Traefik file-provider configuration (JSON is valid YAML) for the local edge. */
export function proxyConfig(routes: Route[], upstreamHost: string) {
  return {
    http: {
      routers: Object.fromEntries(
        routes.map(({ name, pathPrefix, priority }) => [
          name,
          {
            rule: `PathPrefix(\`${pathPrefix}\`)`,
            priority,
            service: name,
            entryPoints: ['web'],
          },
        ]),
      ),
      services: Object.fromEntries(
        routes.map(({ name, localPort }) => [
          name,
          { loadBalancer: { servers: [{ url: `http://${upstreamHost}:${String(localPort)}` }] } },
        ]),
      ),
    },
  };
}

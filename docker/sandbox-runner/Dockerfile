FROM node:22-alpine
WORKDIR /app
RUN apk add --no-cache docker-cli
COPY package.json pnpm-workspace.yaml tsconfig.json ./
COPY packages ./packages
RUN corepack enable && pnpm install --prod=false --frozen-lockfile=false
CMD ["pnpm", "sandbox:dev"]

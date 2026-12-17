# Freewing 教师端

MVP 1.0 默认关闭教师端。根目录的 `pnpm dev`、`pnpm build` 和默认 Compose 服务均跳过该应用，入口 Nginx 对 `/teacher` 及其子路径返回 404。直接运行教师端仅显示未开放提示，不调用课堂接口。

以下步骤仅适用于恢复教师端的版本。先同步开启前端 `packages/ui/src/features.ts` 中的 `CLASSROOM_ENABLED` 与后端课堂开关，再重新构建相关应用。

教师使用已有 Freewing 账号登录。管理员在用户管理的「更多 → 开通教师端」为账号开通权限。登录后创建课堂、邀请学生、布置或补发阅读作业，也可以在班级群发文字消息。

## 本地启动

1. 在本地测试库应用后端迁移 `nestjs/migrations/create-classrooms.sql`，并启动已有 NestJS 后端。教师端开发代理默认使用 `127.0.0.1:3000`。
2. 在前端仓库运行 `pnpm --filter @font/teacher dev`，打开 `http://localhost:5187/teacher/`。
3. 启动学生端 `pnpm --filter @font/english-world dev`。邀请链接默认指向相同主机的 5173 端口。学生端使用其他地址时，可给教师端设置 `VITE_STUDENT_ORIGIN`。

`pnpm --filter @font/teacher build` 输出 `apps/teacher/dist`。静态部署路径为 `/teacher/`，请求通过同源 `/api` 访问后端。

## 独立部署

恢复同源 `/teacher/` 时，将入口 `nginx.conf` 中对应的两个 404 规则替换为以下配置，并重建入口镜像。教师容器不需映射宿主机端口，同源 `/api/` 仍转发到现有后端。根目录 Compose 需先构建教师产物，再通过 `docker compose --profile teacher up` 启用教师服务。

```nginx
location = /teacher {
    return 301 /teacher/;
}

location ^~ /teacher/ {
    set $teacher_frontend teacher-frontend:80;
    proxy_pass http://$teacher_frontend;
    proxy_set_header Host $host;
}
```

在生产发布包中携带下列命令所需的教师构建产物、Dockerfile 与 `deploy/teacher/`，无需携带学生端或后端产物：

```sh
pnpm --filter @font/teacher build
export TEACHER_IMAGE=english-world-teacher:release-001
export INGRESS_NETWORK=deploy_app-network
docker build -f Dockerfile.teacher -t "$TEACHER_IMAGE" .
docker compose -f deploy/teacher/compose.yml up -d --no-deps teacher
```

发布前保留当前教师镜像版本。发布后检查 `/teacher/`、一个教师端资源、缺失资源的 404、以及 `/api/teacher/classrooms` 的匿名 401。若回滚，使用之前的 `TEACHER_IMAGE` 重跑相同的 Compose 命令。教师端更新不需要重载入口 Nginx；入口通过 Docker DNS 查找教师容器。

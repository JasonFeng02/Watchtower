import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Loader2, RotateCw } from "lucide-react";
import { apiGet } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace";
import { TablePagination } from "@/components/common/TablePagination";

interface OperationLog {
  id: number;
  actorId?: number;
  actor: string;
  roleType?: string;
  action: string;
  resource?: string;
  target?: string;
  content?: string;
  ip?: string;
  method?: string;
  path?: string;
  statusCode?: number;
  status?: number;
  createdAt?: string;
  time?: string;
}

interface OperationLogResponse {
  items: OperationLog[];
  total: number;
  page: number;
  pageSize: number;
}

function formatDateTime(dateStr?: string) {
  if (!dateStr) return "-";
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleString("zh-CN", { hour12: false });
}

function actionText(action: string) {
  switch (action) {
    case "login":
      return "登录";
    case "password":
      return "修改密码";
    case "create":
      return "创建";
    case "update":
      return "修改";
    case "delete":
      return "删除";
    default:
      return action || "-";
  }
}

function actionBadgeVariant(action: string) {
  if (action === "delete") return "destructive" as const;
  if (action === "login") return "secondary" as const;
  return "default" as const;
}

export function OperationLogPage() {
  const { isTenant } = useWorkspace();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ["operation-logs", isTenant ? "tenant" : "admin", page, pageSize],
    queryFn: () =>
      apiGet<OperationLogResponse>(
        isTenant ? "/tenant/operation-logs" : "/operation-logs",
        {
          page,
          pageSize,
        },
      ),
  });

  const items = Array.isArray(data?.items) ? data.items : [];
  const total = Number(data?.total || 0);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const handlePageSizeChange = (size: number) => {
    setPageSize(size);
    setPage(1);
  };

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h2 className="page-title">操作日志</h2>
        </div>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="outline" size="icon" onClick={() => refetch()}>
              <RotateCw
                className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`}
              />
            </Button>
          </TooltipTrigger>
          <TooltipContent>刷新</TooltipContent>
        </Tooltip>
      </div>

      <Card className="overflow-hidden">
        <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[210px]">操作时间</TableHead>
                <TableHead className="w-[160px]">操作人</TableHead>
                <TableHead className="w-[110px]">类型</TableHead>
                <TableHead className="w-[130px]">资源</TableHead>
                <TableHead>修改内容</TableHead>
                {!isTenant && <TableHead className="w-[160px]">登录 IP</TableHead>}
                <TableHead className="w-[120px]">状态</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell
                    colSpan={isTenant ? 6 : 7}
                    className="h-32 text-center text-muted-foreground"
                  >
                    <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                  </TableCell>
                </TableRow>
              ) : isError ? (
                <TableRow>
                  <TableCell
                    colSpan={isTenant ? 6 : 7}
                    className="h-32 text-center text-destructive"
                  >
                    获取操作日志失败：{(error as any)?.message || "未知错误"}
                  </TableCell>
                </TableRow>
              ) : items.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={isTenant ? 6 : 7}
                    className="h-32 text-center text-muted-foreground"
                  >
                    暂无数据
                  </TableCell>
                </TableRow>
              ) : (
                items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="text-muted-foreground">
                      {formatDateTime(item.createdAt || item.time)}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{item.actor || "-"}</div>
                      <div className="text-xs text-muted-foreground">
                        {item.roleType || "-"}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={actionBadgeVariant(item.action)}>
                        {actionText(item.action)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {item.resource || "-"}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium" title={item.path || undefined}>
                        {item.content || [item.method, item.path].filter(Boolean).join(" ") || "-"}
                      </div>
                      {item.target ? (
                        <div className="mt-1 text-xs text-muted-foreground">
                          {item.target}
                        </div>
                      ) : null}
                    </TableCell>
                    {!isTenant && (
                      <TableCell className="font-mono text-muted-foreground">
                        {item.ip || "-"}
                      </TableCell>
                    )}
                    <TableCell className="text-muted-foreground">
                      {item.statusCode ?? item.status ?? "-"}
                    </TableCell>
                  </TableRow>
                ))
              )}
          </TableBody>
        </Table>
      </Card>

      <TablePagination
        className="px-4 py-3"
        page={page}
        pageSize={pageSize}
        total={total}
        totalPages={totalPages}
        onPageChange={setPage}
        onPageSizeChange={handlePageSizeChange}
      />
    </div>
  );
}

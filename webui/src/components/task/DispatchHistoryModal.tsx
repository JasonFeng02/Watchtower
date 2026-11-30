import { useQuery } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { apiGet } from "@/lib/api";
import dayjs from "dayjs";

interface DispatchHistoryModalProps {
  taskId: number | null;
  onClose: () => void;
}

export function DispatchHistoryModal({
  taskId,
  onClose,
}: DispatchHistoryModalProps) {
  const { data: dispatches, isLoading } = useQuery({
    queryKey: ["onetime-dispatches", taskId],
    queryFn: () => apiGet(`/tasks/onetime/${taskId}/dispatches`),
    enabled: !!taskId,
  });

  return (
    <Dialog open={!!taskId} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col p-0 overflow-hidden">
        <DialogHeader className="p-6 pb-2">
          <DialogTitle>下发记录</DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-hidden px-6 pb-6 mt-4">
          <div className="border rounded-lg overflow-hidden flex flex-col max-h-[500px]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[180px] ">下发时间</TableHead>
                  <TableHead>参与探针</TableHead>
                </TableRow>
              </TableHeader>
            </Table>
            <ScrollArea className="flex-1">
              <Table>
                <TableBody>
                  {isLoading ? (
                    <TableRow>
                      <TableCell colSpan={2} className="text-center py-10">
                        加载中...
                      </TableCell>
                    </TableRow>
                  ) : dispatches?.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={2} className="text-center py-10">
                        暂无下发记录
                      </TableCell>
                    </TableRow>
                  ) : (
                    dispatches?.map((d: any) => (
                      <TableRow key={d.id}>
                        <TableCell className="w-[180px] font-mono text-sm align-top py-4">
                          {dayjs(d.createdAt).format("YYYY-MM-DD HH:mm:ss")}
                        </TableCell>
                        <TableCell className="py-2">
                          <div className="flex flex-wrap gap-2">
                            {d.probes?.map((probe: string) => (
                              <Badge
                                key={probe}
                                variant="outline"
                                className="bg-green-50 text-green-600 border-green-200 font-normal px-2 py-0.5 rounded-md"
                              >
                                {probe}
                              </Badge>
                            ))}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </ScrollArea>
          </div>
        </div>

        <DialogFooter className="px-6 py-4 border-t flex sm:justify-end">
          <div className="flex flex-1 items-center">
            {/* Pagination placeholder as seen in screenshot if needed */}
          </div>
          <Button variant="outline" onClick={onClose} className="px-8">
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

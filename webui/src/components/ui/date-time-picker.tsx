import { useMemo } from "react";
import dayjs from "dayjs";
import { CalendarClock } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export function DateTimePicker({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (next: string) => void;
  className?: string;
}) {
  const parsed = useMemo(() => {
    const p = dayjs(value);
    return p.isValid() ? p : dayjs();
  }, [value]);

  const selectedDate = parsed.toDate();
  const fullText = parsed.format("YYYY-MM-DD HH:mm");
  const selectedHour = parsed.format("HH");
  const selectedMinute = parsed.format("mm");

  const apply = (next: ReturnType<typeof dayjs>) => {
    onChange(next.second(0).millisecond(0).format("YYYY-MM-DDTHH:mm"));
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          className={`h-9 w-full min-w-0 justify-between px-2.5 font-normal ${className || ""}`}
        >
          <span className="truncate text-sm" title={fullText}>{fullText}</span>
          <CalendarClock className="h-4 w-4 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <div className="space-y-2 p-2">
          <Calendar
            mode="single"
            selected={selectedDate}
            onSelect={(date) => {
              if (!date) return;
              apply(dayjs(date).hour(parsed.hour()).minute(parsed.minute()));
            }}
            initialFocus
          />
          <div className="flex items-center gap-1.5 px-1 pb-1 min-w-0">
            <Select
              value={selectedHour}
              onValueChange={(nextHour) => {
                apply(parsed.hour(Number.parseInt(nextHour, 10)));
              }}
            >
              <SelectTrigger className="h-8 min-w-[86px] flex-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0")).map((hour) => (
                  <SelectItem key={`time-hour-${hour}`} value={hour}>
                    {hour} 时
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="text-xs text-muted-foreground">:</span>
            <Select
              value={selectedMinute}
              onValueChange={(nextMinute) => {
                apply(parsed.minute(Number.parseInt(nextMinute, 10)));
              }}
            >
              <SelectTrigger className="h-8 min-w-[86px] flex-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0")).map((minute) => (
                  <SelectItem key={`time-minute-${minute}`} value={minute}>
                    {minute} 分
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

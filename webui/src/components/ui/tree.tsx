import React, { useState } from "react";
import { ChevronRight, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface TreeNodeData {
  id: string;
  name: string;
  icon?: React.ReactNode;
  children?: TreeNodeData[];
  type?: "region" | "site" | "global";
  originalId?: number;
}

interface TreeProps {
  data: TreeNodeData[];
  selectedId?: string;
  onSelect?: (node: TreeNodeData) => void;
  className?: string;
}

export function Tree({ data, selectedId, onSelect, className }: TreeProps) {
  return (
    <div className={cn("flex flex-col select-none", className)}>
      {data.map((node) => (
        <TreeNode
          key={node.id}
          node={node}
          selectedId={selectedId}
          onSelect={onSelect}
          defaultExpanded={true}
        />
      ))}
    </div>
  );
}

interface TreeNodeProps {
  node: TreeNodeData;
  selectedId?: string;
  onSelect?: (node: TreeNodeData) => void;
  defaultExpanded?: boolean;
  level?: number;
}

function TreeNode({
  node,
  selectedId,
  onSelect,
  defaultExpanded = false,
  level = 0,
}: TreeNodeProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const isSelected = selectedId === node.id;
  const hasChildren = node.children && node.children.length > 0;

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsExpanded(!isExpanded);
  };

  const handleSelect = (e: React.MouseEvent) => {
    e.stopPropagation();
    onSelect?.(node);
  };

  return (
    <div className="flex flex-col">
      <div
        className={cn(
          "flex items-center py-1.5 px-2 rounded-md cursor-pointer text-sm transition-colors",
          isSelected
            ? "bg-accent text-accent-foreground font-medium"
            : "hover:bg-muted/50 text-muted-foreground hover:text-foreground",
        )}
        style={{ paddingLeft: `${level * 16 + 8}px` }}
        onClick={handleSelect}
      >
        <div
          className="mr-1 w-4 h-4 flex items-center justify-center shrink-0"
          onClick={hasChildren ? handleToggle : undefined}
        >
          {hasChildren ? (
            isExpanded ? (
              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground/70" />
            ) : (
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/70" />
            )
          ) : (
            <div className="w-4 h-4" />
          )}
        </div>
        {node.icon && <div className="mr-2 shrink-0">{node.icon}</div>}
        <span className="truncate">{node.name}</span>
      </div>

      {hasChildren && isExpanded && (
        <div className="flex flex-col">
          {node.children!.map((child) => (
            <TreeNode
              key={child.id}
              node={child}
              selectedId={selectedId}
              onSelect={onSelect}
              defaultExpanded={defaultExpanded}
              level={level + 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

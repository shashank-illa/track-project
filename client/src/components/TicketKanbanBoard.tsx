import { DndContext, PointerSensor, useDroppable, useSensor, useSensors, type DragEndEvent, useDraggable } from '@dnd-kit/core';
import { Bug, CheckSquare, MessageSquare, RotateCcw } from 'lucide-react';
import type { EnvItem, TicketRow } from '../types/workspace';

function DraggableCard({ ticket, onOpen }: { ticket: TicketRow; onOpen: (t: TicketRow) => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `ticket-${ticket.id}`,
    data: { ticket },
  });

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      onClick={() => onOpen(ticket)}
      className={`rounded-lg border border-slate-800 bg-slate-950 p-3 space-y-2 cursor-grab active:cursor-grabbing ${
        isDragging ? 'opacity-60 ring-2 ring-emerald-400' : 'hover:border-slate-700'
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1 font-mono text-emerald-400">
          {ticket.type === 'Bug' ? <Bug className="w-3.5 h-3.5 text-rose-400" /> : <CheckSquare className="w-3.5 h-3.5 text-sky-400" />}
          {ticket.testCaseKey}
        </span>
        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">{ticket.severity}</span>
      </div>
      <div className="text-sm font-medium leading-snug">{ticket.title}</div>
      <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
        <span>{ticket.priority}</span>
        <div className="flex items-center gap-2">
          {ticket.reopenCount > 0 && (
            <span className="inline-flex items-center gap-0.5 text-rose-400">
              <RotateCcw className="w-3 h-3" />
              {ticket.reopenCount}
            </span>
          )}
          <span className="inline-flex items-center gap-0.5">
            <MessageSquare className="w-3 h-3" />
            {ticket.commentCount}
          </span>
          <span className="w-6 h-6 rounded-full bg-slate-800 flex items-center justify-center text-[10px] text-slate-200">
            {ticket.assigneeName ? ticket.assigneeName.slice(0, 2).toUpperCase() : '—'}
          </span>
        </div>
      </div>
    </div>
  );
}

function DroppableColumn({
  env,
  items,
  onOpenTicket,
}: {
  env: EnvItem;
  items: TicketRow[];
  onOpenTicket: (t: TicketRow) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `env-${env.id}` });

  return (
    <div
      ref={setNodeRef}
      className={`w-72 shrink-0 rounded-xl border bg-slate-900/90 p-3 flex flex-col gap-2.5 max-h-[72vh] ${
        isOver ? 'border-emerald-400' : 'border-slate-800'
      }`}
    >
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: env.color }} />
          <span className="text-sm font-medium">{env.name}</span>
        </div>
        <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-300">{items.length}</span>
      </div>
      <div className="space-y-2 overflow-y-auto pr-0.5">
        {items.map((t) => (
          <DraggableCard key={t.id} ticket={t} onOpen={onOpenTicket} />
        ))}
      </div>
    </div>
  );
}

export default function TicketKanbanBoard({
  environments,
  tickets,
  onMoveTicket,
  onOpenTicket,
}: {
  environments: EnvItem[];
  tickets: TicketRow[];
  onMoveTicket: (ticketId: number, targetEnvId: number) => void;
  onOpenTicket: (t: TicketRow) => void;
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;

    const ticket = active.data.current?.ticket as TicketRow | undefined;
    const overId = String(over.id);
    if (!ticket || !overId.startsWith('env-')) return;

    const targetEnvId = Number(overId.replace('env-', ''));
    if (Number.isInteger(targetEnvId) && targetEnvId !== ticket.environmentId) {
      onMoveTicket(ticket.id, targetEnvId);
    }
  };

  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
      <div className="flex gap-3 overflow-x-auto pb-3">
        {environments.map((env) => (
          <DroppableColumn
            key={env.id}
            env={env}
            items={tickets.filter((t) => t.environmentId === env.id)}
            onOpenTicket={onOpenTicket}
          />
        ))}
      </div>
    </DndContext>
  );
}
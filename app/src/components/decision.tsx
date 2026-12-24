import { Input, Press, Stack, Surface, Text } from "doomed";
import type { DecisionKind } from "../sync";
import { Tag } from "./tag";
import { ago, kindLabel, line } from "./words";

export interface Question {
  id: string;
  kind: DecisionKind;
  repo: string;
  agent: string;
  question: string;
  context: string;
  options: readonly { label: string; consequence: string }[];
  recommended: number;
  askedAt: number;
}

export function DecisionCard({ decision, now, note, about, onNote, onAnswer }: { decision: Question; now: number; note: string; about?: { label: string; onPress: () => void }; onNote: (note: string) => void; onAnswer: (choice: number) => void }) {
  const { kind, options, question } = decision;
  return (
    <Surface label={question} color="surface" border="strong">
      <Stack gap="md">
        <Stack
          direction="row"
          align="center"
          start={<Text size="sm" color="muted">{line(decision.agent || "Vein", decision.repo, ago(now, decision.askedAt))}</Text>}
          end={<Tag label={kindLabel[kind]} color={kind === "question" ? "info" : "warning"} />}
        />
        <Stack gap="sm">
          <Text size="lg" role="heading">{question}</Text>
          {decision.context && <Text>{decision.context}</Text>}
        </Stack>
        {options.length > 0 && (
          <Stack gap="sm" label="Options">
            {options.map((option, index) => (
              <Press key={index} label={option.label} variant="outline" width="fill" onPress={() => onAnswer(index)}>
                <Stack
                  direction="row"
                  align="center"
                  gap="md"
                  start={
                    <Stack gap="xs">
                      <Text weight="bold">{option.label}</Text>
                      {option.consequence && <Text size="sm" color="muted">{option.consequence}</Text>}
                    </Stack>
                  }
                  end={index === decision.recommended && <Tag label="Recommended" color="info" />}
                />
              </Press>
            ))}
          </Stack>
        )}
        <Stack direction="row" gap="sm" align="center">
          <Input
            label={kind === "question" ? "Your own answer" : "Note for the agent"}
            placeholder={kind === "question" ? (options.length > 0 ? "Answer in your own words, or add a note" : "Your answer") : "Add a note, if you like"}
            width="fill"
            value={note}
            onChange={onNote}
            onSubmit={kind === "question" ? () => onAnswer(-1) : undefined}
          />
          {kind === "question" && <Press label="Send" variant="outline" disabled={!note.trim()} onPress={() => onAnswer(-1)} />}
        </Stack>
        {about && (
          <Stack direction="row">
            <Press label={about.label} variant="ghost" compact onPress={about.onPress} />
          </Stack>
        )}
      </Stack>
    </Surface>
  );
}

import { Icon, Input, Press, Stack, Surface, Text } from "doomed";
import type { DecisionKind } from "../sync";
import { Diff } from "./diff";
import { Fact } from "./frame";
import { Tag, Who } from "./marks";
import { Prose } from "./prose";
import { ago, kindLook, line } from "./words";

export interface Question {
  id: string;
  kind: DecisionKind;
  repo: string;
  agent: string;
  question: string;
  context: string;
  options: readonly { label: string; consequence: string }[];
  recommended: number;
  status: string;
  answer: string;
  note: string;
  askedAt: number;
  answeredAt: number;
}

interface Props {
  decision: Question;
  now: number;
  note: string;
  /** The change that this is about. */
  diff: string;
  about?: { label: string; onPress: () => void };
  onNote: (note: string) => void;
  onAnswer: (choice: number) => void;
}

export function DecisionDetail({ decision, now, note, diff, about, onNote, onAnswer }: Props) {
  const { kind, options } = decision;
  const own = kind === "question";
  return (
    <Stack gap="lg" label={decision.question}>
      <Stack gap="md">
        <Stack direction="row" gap="md" align="center">
          <Tag label={kindLook[kind].label} tone={kindLook[kind].tone} />
          <Who name={decision.agent || "Vein"} />
          <Text size="sm" color="muted">{line(decision.repo, ago(now, decision.askedAt))}</Text>
        </Stack>
        <Text size="xl" role="heading">{decision.question}</Text>
        {decision.context && <Prose>{decision.context}</Prose>}
      </Stack>
      {decision.status === "answered" ? (
        <Surface color="surfaceHigh" border="none" label="Your answer">
          <Stack gap="xs">
            <Text size="xs" color="muted">{line("You answered", ago(now, decision.answeredAt))}</Text>
            <Text size="sm" weight="medium">{decision.answer}</Text>
            {decision.note && decision.note !== decision.answer && <Text size="sm">{decision.note}</Text>}
          </Stack>
        </Surface>
      ) : (
        <Stack gap="sm">
          {options.map((option, index) => (
            <Press key={index} label={option.label} variant="outline" radius="md" width="fill" onPress={() => onAnswer(index)}>
              <Stack direction="row" gap="sm">
                <Stack gap="xs" width="fill">
                  <Text size="sm" weight="medium">{option.label}</Text>
                  {option.consequence && <Text size="sm" color="muted">{option.consequence}</Text>}
                </Stack>
                {index === decision.recommended && <Tag label="Recommended" tone="muted" />}
                <Icon name="chevronRight" color="muted" />
              </Stack>
            </Press>
          ))}
          <Stack direction="row" gap="sm">
            <Input
              label={own ? "Your own answer" : "Note for the agent"}
              placeholder={own ? (options.length > 0 ? "Or answer in your own words" : "Your answer") : "Add a note first, if you like"}
              width="fill"
              value={note}
              onChange={onNote}
              onSubmit={own && note.trim() ? () => onAnswer(-1) : undefined}
            />
            {own && <Press label="Send" color="accent" disabled={!note.trim()} onPress={() => onAnswer(-1)} />}
          </Stack>
        </Stack>
      )}
      {diff && (
        <Fact label="What it changes">
          <Diff id={`diff-${decision.id}`} diff={diff} />
        </Fact>
      )}
      {about && (
        <Stack direction="row">
          <Press label={about.label} variant="outline" compact onPress={about.onPress} />
        </Stack>
      )}
    </Stack>
  );
}

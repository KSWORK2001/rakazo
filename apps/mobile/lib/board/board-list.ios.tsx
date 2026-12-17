import { Button, HStack, Image, Menu, Section, Text, VStack } from "@expo/ui/swift-ui";
import {
  contentShape,
  disabled,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  multilineTextAlignment,
  refreshable,
  shapes,
} from "@expo/ui/swift-ui/modifiers";
import { useLingui } from "@lingui/react/macro";
import { formatTicketDueDate, isTicketOverdue, TICKET_STATUSES } from "@rakazo/contracts";
import { useEffect } from "react";
import { AccessibilityInfo } from "react-native";
import { NativeInsetList, useInsetListEdges } from "../../components/native/native-inset-list";
import { getActiveUiLocale } from "../i18n/i18n";
import { useFloatingHeaderInset } from "../layout/floating-header";
import { native, useMobileTokens, useResolvedAppearance } from "../native/native";
import { boardRefreshFailure, ticketPriorityLabel, ticketStatusLabel } from "./board";
import type { BoardListProps } from "./board-list";

/** A SwiftUI inset list: a section per column, and a pull-down menu on each ticket to move it. */
export function BoardList({
  sections,
  error,
  refreshFailures,
  moving = false,
  onMove,
  onArchive,
  onRefresh,
}: BoardListProps) {
  const { t } = useLingui();
  const headerInset = useFloatingHeaderInset();
  const edges = useInsetListEdges();
  const tokens = useMobileTokens();
  // Re-rendered with the appearance, so the rows read the new theme's `native` colours.
  useResolvedAppearance();
  const lastStatus = sections.at(-1)?.status;
  // A failed refresh leaves older tickets on screen, so tell VoiceOver it failed.
  useEffect(() => {
    if (error) AccessibilityInfo.announceForAccessibility(boardRefreshFailure(error));
  }, [error, refreshFailures]);
  return (
    <NativeInsetList
      background={native.groupedPage}
      seedColor={tokens.foreground}
      modifiers={[refreshable(onRefresh)]}
    >
      {headerInset > 0 || error ? (
        <Section
          modifiers={edges.modifiers}
          header={edges.header}
          footer={
            error ? (
              <Text modifiers={[font({ textStyle: "footnote" })]}>
                {boardRefreshFailure(error)}
              </Text>
            ) : undefined
          }
        >
          {null}
        </Section>
      ) : null}
      {sections.map((section) => (
        <Section
          key={section.status}
          title={ticketStatusLabel(section.status)}
          footer={section.status === lastStatus ? edges.footer : undefined}
        >
          {section.tickets.map((ticket) => (
            <Menu
              key={ticket.id}
              modifiers={[disabled(moving)]}
              label={
                <VStack
                  alignment="leading"
                  spacing={3}
                  modifiers={[
                    frame({ maxWidth: Number.POSITIVE_INFINITY, alignment: "leading" }),
                    contentShape(shapes.rectangle()),
                  ]}
                >
                  <Text
                    modifiers={[
                      font({ textStyle: "footnote" }),
                      foregroundStyle({ type: "hierarchical", style: "secondary" }),
                    ]}
                  >
                    {ticket.ref}
                  </Text>
                  <Text
                    modifiers={[
                      lineLimit(2),
                      multilineTextAlignment("leading"),
                      foregroundStyle(tokens.foreground),
                    ]}
                  >
                    {ticket.title}
                  </Text>
                  {ticket.priority !== "normal" || ticket.dueDate ? (
                    <HStack spacing={10} modifiers={[font({ textStyle: "footnote" })]}>
                      {ticket.priority !== "normal" ? (
                        <Text
                          modifiers={[
                            font({ textStyle: "footnote", weight: "medium" }),
                            foregroundStyle(
                              ticket.priority === "urgent"
                                ? tokens.destructive
                                : ticket.priority === "high"
                                  ? tokens.warning
                                  : { type: "hierarchical", style: "secondary" },
                            ),
                          ]}
                        >
                          {ticketPriorityLabel(ticket.priority)}
                        </Text>
                      ) : null}
                      {ticket.dueDate ? (
                        <HStack
                          spacing={3}
                          modifiers={[
                            foregroundStyle(
                              isTicketOverdue(ticket)
                                ? tokens.destructive
                                : { type: "hierarchical", style: "secondary" },
                            ),
                          ]}
                        >
                          <Image systemName="calendar" />
                          <Text modifiers={[font({ textStyle: "footnote" })]}>
                            {formatTicketDueDate(ticket.dueDate, getActiveUiLocale())}
                          </Text>
                        </HStack>
                      ) : null}
                    </HStack>
                  ) : null}
                </VStack>
              }
            >
              {!ticket.archivedAt ? (
                <Section title={t`Move to`}>
                  {TICKET_STATUSES.filter((status) => status !== ticket.status).map((status) => (
                    <Button
                      key={status}
                      label={ticketStatusLabel(status)}
                      onPress={() => onMove(ticket, status)}
                    />
                  ))}
                </Section>
              ) : null}
              {ticket.archivedAt !== undefined ? (
                <Button
                  label={ticket.archivedAt ? t`Restore ticket` : t`Archive ticket`}
                  onPress={() => onArchive(ticket)}
                />
              ) : null}
            </Menu>
          ))}
        </Section>
      ))}
    </NativeInsetList>
  );
}

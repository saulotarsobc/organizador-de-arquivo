import { Paper, Text, ThemeIcon, Title, UnstyledButton } from "@mantine/core";
import { IconChevronRight, IconWallet } from "@tabler/icons-react";
import { Link } from "react-router-dom";
import classes from "./home.module.css";

const modules = [
  {
    name: "Contas",
    path: "/contas",
    description: "Documentos mensais, checklists de fechamento e auditorias.",
    icon: IconWallet,
  },
];

export function HomePage() {
  return (
    <div className={classes.page}>
      <Paper withBorder className={classes.welcome}>
        <Title order={1} className={classes.heading}>
          Bem-vindo ao Arquivo da Congregação
        </Title>
        <Text size="sm" c="dimmed" className={classes.intro}>
          Um espaço para organizar e consultar os registros da congregação.
        </Text>
      </Paper>

      <section className={classes.modules} aria-labelledby="modules-heading">
        <Title order={2} id="modules-heading" size="h4">
          Módulos
        </Title>
        <div className={classes.grid}>
          {modules.map(({ name, path, description, icon: Icon }) => (
            <UnstyledButton
              key={path}
              component={Link}
              to={path}
              className={classes.card}
              aria-labelledby={`module-${name}`}
              aria-describedby={`module-description-${name}`}
            >
              <ThemeIcon
                size={42}
                radius="md"
                variant="light"
                className={classes.moduleIcon}
                aria-hidden="true"
              >
                <Icon size={23} stroke={1.65} />
              </ThemeIcon>
              <div className={classes.cardCopy}>
                <Title order={3} size="h4" id={`module-${name}`}>
                  {name}
                </Title>
                <Text size="sm" c="dimmed" id={`module-description-${name}`}>
                  {description}
                </Text>
              </div>
              <IconChevronRight
                size={17}
                className={classes.arrow}
                aria-hidden="true"
              />
            </UnstyledButton>
          ))}
        </div>
      </section>
    </div>
  );
}

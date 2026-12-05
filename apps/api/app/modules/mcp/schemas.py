"""Bounded MCP inputs, shared with the application's human approval handler."""

from datetime import date, datetime, timedelta
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

from app.routes import calendar, databases, fitness, notes

Text = Annotated[str, Field(min_length=1, max_length=10_000)]
Title = Annotated[str, Field(min_length=1, max_length=255)]
Limit = Annotated[int, Field(ge=1, le=100)]
Category = Literal["fact", "profile", "preference", "correction"]


def _naive(value: object) -> bool:
    if isinstance(value, datetime):
        return value.tzinfo is None
    if isinstance(value, BaseModel):
        return any(_naive(getattr(value, name)) for name in type(value).model_fields)
    if isinstance(value, dict):
        return any(_naive(item) for item in value.values())
    if isinstance(value, list):
        return any(_naive(item) for item in value)
    return False


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, allow_inf_nan=False)

    @model_validator(mode="after")
    def explicit_offsets(self) -> "Input":
        # App models accept naive datetimes; MCP callers must always state the offset.
        if any(_naive(getattr(self, name)) for name in type(self).model_fields):
            raise ValueError("Datetimes need an explicit UTC offset")
        return self


class DateRange(Input):
    start: date
    end: date

    @model_validator(mode="after")
    def valid_range(self) -> "DateRange":
        if not self.start <= self.end <= self.start + timedelta(days=366):
            raise ValueError("Date range must be ordered and at most 366 days")
        return self


class MemoryFilters(Input):
    category: Category | None = None


class MemoryCreate(Input):
    content: Text
    category: Category = "fact"
    # The existing memory model has no arbitrary metadata field.
    metadata: dict[str, str] = Field(default_factory=dict, max_length=0)


class Changes(Input):
    @model_validator(mode="after")
    def valid_changes(self) -> "Changes":
        if not self.model_fields_set:
            raise ValueError("Supply at least one change")
        clearable = {"description", "due_date", "plan", "icon", "color_override"}
        for field in self.model_fields_set - clearable:
            if getattr(self, field) is None:
                raise ValueError("This field cannot be cleared")
        return self


class MemoryChanges(Changes):
    content: Text | None = None
    category: Category | None = None


class MemoryUpdate(Input):
    id: UUID
    changes: MemoryChanges


class TaskCreate(Input):
    title: Title
    description: Text | None = None
    due_date: AwareDatetime | None = None
    priority: Literal["low", "normal", "high"] = "normal"


class TaskChanges(Changes):
    title: Title | None = None
    description: Text | None = None
    due_date: AwareDatetime | None = None
    priority: Literal["low", "normal", "high"] | None = None
    completed: bool | None = None


class TaskUpdate(Input):
    id: UUID
    changes: TaskChanges


class Identifier(Input):
    id: UUID


class Activity(Input):
    title: Title
    start_at: AwareDatetime
    end_at: AwareDatetime

    @model_validator(mode="after")
    def valid_times(self) -> "Activity":
        if self.end_at <= self.start_at:
            raise ValueError("end_at must follow start_at")
        return self


class DailyPlan(Input):
    date: date
    activities: list[Activity] = Field(min_length=1, max_length=50)


class Quantity(Input):
    amount: float = Field(gt=0, le=100_000)
    unit: str = Field(default="item", min_length=1, max_length=32)


class GroceryCreate(Input):
    name: Title
    quantity: Quantity = Field(default_factory=lambda: Quantity(amount=1))
    category: str = Field(default="other", min_length=1, max_length=64)


class GroceryChanges(Changes):
    name: Title | None = None
    quantity: Quantity | None = None
    category: str | None = Field(default=None, min_length=1, max_length=64)


class GroceryUpdate(Input):
    id: UUID
    changes: GroceryChanges


class WorkoutSet(Input):
    exercise_id: UUID
    set_number: int = Field(ge=1, le=100)
    reps: int | None = Field(default=None, ge=0, le=10_000)
    weight: float | None = Field(default=None, ge=0, le=10_000)
    distance_km: float | None = Field(default=None, gt=0, le=10_000)
    duration_min: float | None = Field(default=None, gt=0, le=10_000)


class WorkoutCreate(Input):
    date: AwareDatetime
    type: Title = "Workout"
    exercises: list[WorkoutSet] = Field(min_length=1, max_length=200)


class WorkoutChanges(Changes):
    date: AwareDatetime | None = None
    type: Title | None = None
    plan: list[Title] | None = Field(default=None, max_length=50)


class WorkoutUpdate(Input):
    id: UUID
    changes: WorkoutChanges


class NoteCreate(Input):
    title: Title
    content: Text


Short = Annotated[str, Field(max_length=255)]
# Same limits as the calendar editor: one emoji (or short symbol) and a #RRGGBB override.
Icon = Annotated[str, Field(min_length=1, max_length=32)]
Color = Annotated[str, Field(pattern=calendar.HEX)]
Amount = Annotated[float, Field(ge=0, le=100_000)]
Units = Annotated[int, Field(ge=0, le=1_000)]


class EventCreate(Input):
    calendar_id: UUID
    title: Title
    start_at: AwareDatetime
    end_at: AwareDatetime
    all_day: bool = False
    description: Text | None = None
    location: Short | None = None
    icon: Icon | None = None
    color_override: Color | None = None
    reminder_minutes: int | None = Field(default=None, ge=0, le=40_320)
    rrule: Literal["DAILY", "WEEKLY", "MONTHLY", "YEARLY"] | None = None
    recurrence_count: int | None = Field(default=None, ge=1, le=730)
    # Health links create planned workouts/meals, so they require fitness:write.
    workout_type: Title | None = None
    meal_type: Literal["breakfast", "lunch", "dinner", "snack"] | None = None

    @model_validator(mode="after")
    def valid_times(self) -> "EventCreate":
        if self.end_at <= self.start_at:
            raise ValueError("end_at must follow start_at")
        return self


class EventChanges(Changes):
    calendar_id: UUID | None = None
    title: Title | None = None
    start_at: AwareDatetime | None = None
    end_at: AwareDatetime | None = None
    all_day: bool | None = None
    description: Text | None = None
    location: Short | None = None
    # null removes the emoji or returns the event to its calendar's color.
    icon: Icon | None = None
    color_override: Color | None = None
    reminder_minutes: int | None = Field(default=None, ge=0, le=40_320)


class EventUpdate(Input):
    id: UUID
    changes: EventChanges
    scope: Literal["all", "this"] = "all"
    occurrence_start: AwareDatetime | None = None


class EventDelete(Input):
    id: UUID
    scope: Literal["all", "this", "following"] = "all"
    occurrence_start: AwareDatetime | None = None


MealType = Literal["breakfast", "lunch", "dinner", "snack"]


class MealCreate(Input):
    date: AwareDatetime
    meal_type: MealType = "lunch"
    status: Literal["planned", "logged"] = "logged"
    notes: Text | None = None
    calories: Amount | None = None
    protein_g: Amount | None = None
    carbs_g: Amount | None = None
    fat_g: Amount | None = None
    water_units: Units = 0
    veg_units: Units = 0
    fruit_units: Units = 0


class MealChanges(Changes):
    date: AwareDatetime | None = None
    meal_type: MealType | None = None
    status: Literal["planned", "logged"] | None = None
    notes: Text | None = None
    calories: Amount | None = None
    protein_g: Amount | None = None
    carbs_g: Amount | None = None
    fat_g: Amount | None = None
    water_units: Units | None = None
    veg_units: Units | None = None
    fruit_units: Units | None = None


class MealUpdate(Input):
    id: UUID
    changes: MealChanges


class FoodExtras(Input):
    date: date
    water_units: Units | None = None
    veg_units: Units | None = None
    fruit_units: Units | None = None


class GarmentCreate(Input):
    name: Title
    category: Annotated[str, Field(min_length=1, max_length=100)]
    brand: Annotated[str, Field(max_length=100)] = ""
    size: Annotated[str, Field(max_length=50)] = ""
    color: Annotated[str, Field(max_length=100)] = ""
    notes: Text | None = None


class GarmentChanges(Changes):
    name: Title | None = None
    category: Annotated[str, Field(min_length=1, max_length=100)] | None = None
    brand: Annotated[str, Field(max_length=100)] | None = None
    size: Annotated[str, Field(max_length=50)] | None = None
    color: Annotated[str, Field(max_length=100)] | None = None
    notes: Text | None = None
    archived: bool | None = None


class GarmentUpdate(Input):
    id: UUID
    changes: GarmentChanges


class OutfitCreate(Input):
    name: Title
    notes: Text | None = None
    garment_ids: list[UUID] = Field(min_length=1, max_length=100)


class OutfitChanges(Changes):
    name: Title | None = None
    notes: Text | None = None
    garment_ids: list[UUID] | None = Field(default=None, min_length=1, max_length=100)


class OutfitUpdate(Input):
    id: UUID
    changes: OutfitChanges


class OutfitSchedule(Input):
    outfit_id: UUID
    calendar_id: UUID
    date: date


class AppChanges(Input):
    """An app patch model; at least one field must be supplied."""

    @model_validator(mode="after")
    def some_change(self) -> "AppChanges":
        changes = getattr(self, "changes", None)
        if isinstance(changes, BaseModel) and not changes.model_fields_set:
            raise ValueError("Supply at least one change")
        return self


# Notes
class NoteChanges(Input):
    title: Title | None = None
    icon: Annotated[str, Field(max_length=16)] | None = None
    parent_page_id: UUID | None = None
    properties: dict[str, object] | None = None

    @model_validator(mode="after")
    def valid_changes(self) -> "NoteChanges":
        if not self.model_fields_set:
            raise ValueError("Supply at least one change")
        if {"title", "properties"} & {k for k in self.model_fields_set if getattr(self, k) is None}:
            raise ValueError("This field cannot be cleared")
        return self


class NoteUpdate(Input):
    id: UUID
    changes: NoteChanges


class Mark(BaseModel):
    # Not Input: text formatting must keep its exact whitespace.
    model_config = ConfigDict(extra="forbid")
    type: Literal["bold", "italic", "strike", "code", "underline", "link"]
    attrs: dict[str, str | None] | None = None

    @model_validator(mode="after")
    def safe_link(self) -> "Mark":
        href = (self.attrs or {}).get("href") or ""
        if self.type == "link" and not href.startswith(("https://", "http://", "mailto:")):
            raise ValueError("Links need an http(s) or mailto address")
        return self


class Node(BaseModel):
    """A Notes editor block; only node types the editor renders natively are accepted."""

    model_config = ConfigDict(extra="forbid")
    type: Literal[
        "paragraph",
        "text",
        "heading",
        "bulletList",
        "orderedList",
        "listItem",
        "taskList",
        "taskItem",
        "blockquote",
        "codeBlock",
        "horizontalRule",
        "hardBreak",
    ]
    attrs: dict[str, str | int | bool | None] | None = None
    content: list["Node"] | None = Field(default=None, max_length=500)
    marks: list[Mark] | None = Field(default=None, max_length=10)
    text: Annotated[str, Field(min_length=1, max_length=10_000)] | None = None


class Doc(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["doc"]
    content: list[Node] = Field(min_length=1, max_length=500)


class NoteText(Input):
    id: UUID
    content: Text | Doc


class NoteAppend(Input):
    id: UUID
    content: Text
    position: Literal["start", "end"] = "end"


class LinkCreate(Input):
    link: notes.LinkCreate


class PropertyCreate(Input):
    database_id: UUID
    property: databases.PropertyCreate


class PropertyUpdate(AppChanges):
    id: UUID
    changes: databases.PropertyPatch


class ViewCreate(Input):
    database_id: UUID
    view: databases.ViewCreate


class ViewUpdate(AppChanges):
    id: UUID
    changes: databases.ViewPatch


# Fitness
class ExerciseCreate(Input):
    exercise: fitness.ExerciseCreate


class ExerciseUpdate(AppChanges):
    id: UUID
    changes: fitness.ExercisePatch


class GoalCreate(Input):
    goal: fitness.GoalCreate


class GoalUpdate(AppChanges):
    id: UUID
    changes: fitness.GoalPatch


class BodyMetricCreate(Input):
    metric: fitness.BodyMetricCreate


class BodyMetricUpdate(AppChanges):
    id: UUID
    changes: fitness.BodyMetricPatch


class SetCreate(Input):
    session_id: UUID
    set: fitness.SetEntryCreate


class SetUpdate(AppChanges):
    session_id: UUID
    id: UUID
    changes: fitness.SetEntryPatch


class SetDelete(Input):
    session_id: UUID
    id: UUID


# Calendar setup
class CalendarCreate(Input):
    calendar: calendar.CalendarWrite


class CalendarUpdate(AppChanges):
    id: UUID
    changes: calendar.CalendarPatch


class CalendarShare(Input):
    calendar_id: UUID
    share: calendar.ShareWrite


class CalendarShareUpdate(Input):
    calendar_id: UUID
    recipient_id: UUID
    role: Literal["viewer", "editor"]


class CalendarUnshare(Input):
    calendar_id: UUID
    recipient_id: UUID


# Proposals that permanently remove data are flagged high risk in the approval UI.
DESTRUCTIVE = {
    "remove_grocery_item",
    "delete_calendar_event",
    "delete_meal_log",
    "delete_garment",
    "delete_outfit",
    "replace_note_content",
    "trash_note",
    "delete_link",
    "delete_database_property",
    "delete_database_view",
    "delete_exercise",
    "delete_fitness_goal",
    "delete_body_metric",
    "delete_workout_set",
    "delete_workout_session",
    "delete_calendar",
    "unshare_calendar",
}

# Health proposals: need fitness scopes and stay hidden from read-only status checks.
HEALTH = {
    "log_workout_session",
    "update_workout_session",
    "log_meal",
    "update_meal_log",
    "delete_meal_log",
    "set_daily_food_extras",
    "create_exercise",
    "update_exercise",
    "delete_exercise",
    "create_fitness_goal",
    "update_fitness_goal",
    "delete_fitness_goal",
    "log_body_metric",
    "update_body_metric",
    "delete_body_metric",
    "add_workout_set",
    "update_workout_set",
    "delete_workout_set",
    "delete_workout_session",
}

WRITE_INPUTS: dict[str, type[Input]] = {
    "create_memory": MemoryCreate,
    "update_memory": MemoryUpdate,
    "create_task": TaskCreate,
    "update_task": TaskUpdate,
    "complete_task": Identifier,
    "create_daily_plan": DailyPlan,
    "add_grocery_item": GroceryCreate,
    "update_grocery_item": GroceryUpdate,
    "remove_grocery_item": Identifier,
    "log_workout_session": WorkoutCreate,
    "update_workout_session": WorkoutUpdate,
    "create_note": NoteCreate,
    "create_calendar_event": EventCreate,
    "update_calendar_event": EventUpdate,
    "delete_calendar_event": EventDelete,
    "log_meal": MealCreate,
    "update_meal_log": MealUpdate,
    "delete_meal_log": Identifier,
    "set_daily_food_extras": FoodExtras,
    "create_garment": GarmentCreate,
    "update_garment": GarmentUpdate,
    "delete_garment": Identifier,
    "create_outfit": OutfitCreate,
    "update_outfit": OutfitUpdate,
    "delete_outfit": Identifier,
    "schedule_outfit": OutfitSchedule,
    "unschedule_outfit": Identifier,
    "update_note": NoteUpdate,
    "replace_note_content": NoteText,
    "append_to_note": NoteAppend,
    "trash_note": Identifier,
    "restore_note": Identifier,
    "create_link": LinkCreate,
    "delete_link": Identifier,
    "create_database_property": PropertyCreate,
    "update_database_property": PropertyUpdate,
    "delete_database_property": Identifier,
    "create_database_view": ViewCreate,
    "update_database_view": ViewUpdate,
    "delete_database_view": Identifier,
    "create_exercise": ExerciseCreate,
    "update_exercise": ExerciseUpdate,
    "delete_exercise": Identifier,
    "create_fitness_goal": GoalCreate,
    "update_fitness_goal": GoalUpdate,
    "delete_fitness_goal": Identifier,
    "log_body_metric": BodyMetricCreate,
    "update_body_metric": BodyMetricUpdate,
    "delete_body_metric": Identifier,
    "add_workout_set": SetCreate,
    "update_workout_set": SetUpdate,
    "delete_workout_set": SetDelete,
    "delete_workout_session": Identifier,
    "create_calendar": CalendarCreate,
    "update_calendar": CalendarUpdate,
    "delete_calendar": Identifier,
    "share_calendar": CalendarShare,
    "update_calendar_share": CalendarShareUpdate,
    "unshare_calendar": CalendarUnshare,
}

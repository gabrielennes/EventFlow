import { 
    IsNotEmpty,
    IsObject,
    IsString,
    MaxLength,
} from 'class-validator';

export class CreateEventDto {
    @IsString()
    @IsNotEmpty()
    @MaxLength(100)
    type: string;

    @IsString()
    @IsNotEmpty()
    @MaxLength(100)
    source: string;

    @IsObject()
    payload: Record<string, unknown>;
}
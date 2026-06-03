import { PartialType } from '@nestjs/mapped-types';
import { CreateUserDto } from './create-user.dto';

// PartialType makes every field of CreateUserDto optional while keeping
// its validation rules — perfect for PATCH-style updates.
export class UpdateUserDto extends PartialType(CreateUserDto) {}
